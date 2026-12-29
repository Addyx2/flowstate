"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { formInput } from "@/lib/actions/schema";
import { recordAudit } from "@/lib/audit";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { whyAsk } from "@/lib/decisions";
import { readShift, shiftTexts } from "@/lib/shift-texts";

function refresh() {
  for (const p of ["/shifts/rotas", "/shifts/open", "/shifts/manage", "/shifts/requests", "/account/settings/decisions", "/watchboard", "/workforce/teams", "/persona"]) revalidatePath(p, "layout");
}

/** Runs a change from the registry, as Assist's confirmed ones are (D79). */
async function act(name: string, input: Record<string, unknown>): Promise<FormState> {
  const user = await requireOffice();
  const result = await runAction(name, input, { user, via: "form" });
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: result.message, undoId: result.undoId };
}

/** Puts back a change to shifts just made. */
export async function undoAction(undoId: string): Promise<FormState> {
  return act("undo_change", { undoId });
}

/** The same, with a text ready for each carer it affects, and a question if the first suggestion was passed over. */
async function actAndOffer(name: string, input: Record<string, unknown>): Promise<FormState> {
  const { agencyId } = await requireOffice();
  const id = String(input.shiftId ?? "");
  const before = await readShift(agencyId, id);
  const since = new Date();
  const result = await act(name, input);
  if (result.error) return result;
  const [texts, why] = await Promise.all([readShift(agencyId, id).then((after) => shiftTexts(agencyId, before, after)), whyAsk(agencyId, id, since)]);
  return { ...result, texts, why };
}

/** Why someone other than the first suggestion was chosen. */
export async function sayWhyAction(input: { decisionId: string; reason: string }): Promise<FormState> {
  return act("say_why", input);
}

/** Sends one of those texts, as the office worded it. */
export async function textAboutShiftAction(input: { carerId: string; message: string }): Promise<FormState> {
  const user = await requireOffice();
  const result = await runAction("text_carer", input, { user, via: "form" });
  return result.ok ? { ok: result.message } : { error: result.error };
}

export async function bookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return actAndOffer("book_shift", formInput(formData));
}

export async function unassignAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return actAndOffer("unassign_shift", formInput(formData));
}

export async function cancelAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return actAndOffer("cancel_shift", formInput(formData));
}

export async function moveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return actAndOffer("move_shift", formInput(formData));
}

/** A shift dropped somewhere else on the calendar. */
export async function dropShiftAction(input: { shiftId: string; date: string; start: string; end: string; carerId?: string }): Promise<FormState> {
  return actAndOffer("move_shift", input);
}

export async function createShiftAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return act("create_shift", formInput(formData));
}

export async function generateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return act("generate_rota", { rotaId: formData.get("rotaId"), week: Number(formData.get("week") ?? 1) });
}

export async function decideAction(formData: FormData): Promise<void> {
  await act("decide_request", { requestId: formData.get("requestId"), approve: formData.get("approve") === "yes" });
}

async function saved(user: Awaited<ReturnType<typeof requireOffice>>, action: string, message: string): Promise<FormState> {
  await recordAudit(user, { action, summary: message, targetType: "Rota" });
  refresh();
  return { ok: message };
}

const rotaSchema = z.object({ packageId: z.string().min(1), name: z.string().trim().min(1, "Name the rota").max(60) });

export async function createRotaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = rotaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const pkg = await prisma.package.findFirst({ where: { id: parsed.data.packageId, agencyId: user.agencyId } });
  if (!pkg) return { error: "Package not found" };
  await prisma.rota.create({ data: { ...parsed.data, agencyId: user.agencyId } });
  return saved(user, "rota.create", `Rota "${parsed.data.name}" created for ${pkg.name}`);
}

const lineSchema = z.object({
  rotaId: z.string().min(1),
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  jobRoleId: z.string().optional(),
  carerId: z.string().optional(),
});

export async function addRotaLineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = lineSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the day and times" };
  const rota = await prisma.rota.findFirst({ where: { id: parsed.data.rotaId, agencyId: user.agencyId } });
  if (!rota) return { error: "Rota not found" };
  const { carerId, jobRoleId } = parsed.data;
  if (carerId && !(await prisma.carer.findFirst({ where: { id: carerId, agencyId: user.agencyId } }))) return { error: "Carer not found" };
  if (jobRoleId && !(await prisma.jobRole.findFirst({ where: { id: jobRoleId, agencyId: user.agencyId } }))) return { error: "Job role not found" };
  await prisma.rotaLine.create({ data: { ...parsed.data, jobRoleId: parsed.data.jobRoleId || null, carerId: parsed.data.carerId || null } });
  return saved(user, "rota.line", "Added to the rota");
}

export async function removeRotaLineAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const id = String(formData.get("lineId") ?? "");
  const line = await prisma.rotaLine.findFirst({ where: { id, rota: { agencyId: user.agencyId } }, include: { rota: true } });
  if (!line) return;
  await prisma.rotaLine.delete({ where: { id } });
  await saved(user, "rota.line_removed", `Removed ${line.startTime}–${line.endTime} from the rota "${line.rota.name}"`);
}
