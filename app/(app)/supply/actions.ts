"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { bookOffer, cancelBooking, confirmHours, recordNoShow, sendRequests } from "@/lib/supply";

const done = () => {
  for (const p of ["/supply/request", "/supply/manage", "/shifts/manage", "/shifts/open", "/watchboard"]) revalidatePath(p);
};

const agencySchema = z.object({
  name: z.string().trim().min(2, "Name the agency").max(80),
  contactName: z.string().trim().max(80).optional(),
  email: z.string().trim().toLowerCase().email("That email doesn't look right").max(120).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  rate: z.union([z.literal(""), z.coerce.number().min(0).max(1000)]).optional(),
});

export async function addAgency(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const parsed = agencySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const count = await prisma.supplyAgency.count({ where: { agencyId: user.agencyId, active: true } });
  const a = await prisma.supplyAgency.create({
    data: {
      agencyId: user.agencyId,
      name: parsed.data.name,
      contactName: parsed.data.contactName || null,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      ratePence: typeof parsed.data.rate === "number" && parsed.data.rate > 0 ? Math.round(parsed.data.rate * 100) : null,
      rank: count + 1,
    },
  });
  await recordAudit(user, { action: "supply.agency_add", summary: `Added ${a.name} to the Preferred Supply List`, targetType: "SupplyAgency", targetId: a.id });
  done();
  return { ok: `${a.name} added.` };
}

/** Moves an agency up or down the list (1 is asked first). */
export async function moveAgency(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const list = await prisma.supplyAgency.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: [{ rank: "asc" }, { createdAt: "asc" }] });
  const i = list.findIndex((a) => a.id === formData.get("id"));
  const j = i + (formData.get("dir") === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  await prisma.$transaction(list.map((a, k) => prisma.supplyAgency.update({ where: { id: a.id }, data: { rank: k + 1 } })));
  done();
}

export async function removeAgency(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const a = await prisma.supplyAgency.findFirst({ where: { id: String(formData.get("id") ?? ""), agencyId: user.agencyId } });
  if (!a) return;
  await prisma.supplyAgency.update({ where: { id: a.id }, data: { active: false } });
  await recordAudit(user, { action: "supply.agency_remove", summary: `Took ${a.name} off the Preferred Supply List`, targetType: "SupplyAgency", targetId: a.id });
  done();
}

export interface SendState extends FormState {
  sent?: { agency: string; url: string; emailed: boolean }[];
}

export async function askAgencies(_prev: SendState, formData: FormData): Promise<SendState> {
  const user = await requireOffice();
  const ids = formData.getAll("supplyAgencyId").map(String);
  const result = await sendRequests(user.agencyId, String(formData.get("shiftId") ?? ""), ids, user);
  done();
  if (!result.ok) return { error: result.error };
  if (!result.sent.length) return { error: `Already asked: ${result.alreadyAsked.join(", ")}.` };
  const emailed = result.sent.filter((s) => s.emailed).length;
  return {
    ok: `Asked ${result.sent.length} agenc${result.sent.length === 1 ? "y" : "ies"}${emailed ? `, ${emailed} by email` : ""}.${
      result.sent.length === emailed ? "" : emailed ? " Send the others their link below." : result.sent.length === 1 ? " Send it its link below." : " Send each one its link below."
    }`,
    sent: result.sent,
  };
}

export async function book(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const r = await bookOffer(user.agencyId, String(formData.get("id") ?? ""), formData.get("checks") === "on", user);
  done();
  return r.ok ? { ok: r.message } : { error: r.error };
}

export async function hours(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const h = Number(formData.get("hours"));
  if (!Number.isFinite(h)) return { error: "Enter the hours, e.g. 1.5" };
  const r = await confirmHours(user.agencyId, String(formData.get("id") ?? ""), Math.round(h * 60), user);
  done();
  return r.ok ? { ok: r.message } : { error: r.error };
}

export async function noShow(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await recordNoShow(user.agencyId, String(formData.get("id") ?? ""), user);
  done();
}

export async function cancel(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await cancelBooking(user.agencyId, String(formData.get("id") ?? ""), user);
  done();
}

/** The agreed hourly charge, to check the agency's invoices against. */
export async function setRate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireOffice();
  const a = await prisma.supplyAgency.findFirst({ where: { id: String(formData.get("id") ?? ""), agencyId: user.agencyId } });
  if (!a) return { error: "Agency not found." };
  const raw = String(formData.get("rate") ?? "").trim();
  const rate = raw === "" ? null : Number(raw);
  if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1000)) return { error: "Enter a rate like 28.50" };
  await prisma.supplyAgency.update({ where: { id: a.id }, data: { ratePence: rate ? Math.round(rate * 100) : null } });
  await recordAudit(user, { action: "supply.rate", summary: `${a.name}'s agreed rate set to ${rate ? `£${rate.toFixed(2)}/h` : "none"}`, targetType: "SupplyAgency", targetId: a.id });
  done();
  return { ok: "Saved." };
}
