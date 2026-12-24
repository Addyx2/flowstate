"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import {
  isWatchType,
  RAPPORT_STEP,
  rapportScore,
  runRoutine,
  WATCH_TYPES,
} from "@/lib/associate";
import { recordAudit } from "@/lib/audit";
import type { WatchType } from "@/lib/associate";
import { createRoutine as createRoutineFor, createWatch } from "@/lib/rounds";
import { rapportLevel } from "@/lib/qualifiers";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import { allow } from "@/lib/rate-limit";
import { toE164 } from "@/lib/sms";
import {
  describeSchedule,
  nextRun,
  parseTime,
  type Cadence,
} from "@/lib/schedule";

const PATH = "/persona/associate";
const MAX_RULES = 10;

const done = () => revalidatePath(PATH);

const routineSchema = z
  .object({
    name: z.string().trim().min(2, "Name the routine").max(60),
    prompt: z.string().trim().min(5, "Say what Assist should do").max(1000),
    cadence: z.enum(["DAILY", "WEEKDAYS", "WEEKLY"]),
    weekday: z.coerce.number().int().min(0).max(6).optional(),
    time: z
      .string()
      .refine((t) => parseTime(t) !== null, "Choose a time like 07:30"),
    emailResult: z.literal("on").optional(),
  })
  .transform((v) => ({
    ...v,
    weekday: v.cadence === "WEEKLY" ? (v.weekday ?? 1) : null,
    emailResult: v.emailResult === "on",
  }));

export async function createRoutine(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const parsed = routineSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const res = await createRoutineFor(user, {
    ...parsed.data,
    cadence: parsed.data.cadence as Cadence,
  });
  if (!res.ok) return { error: res.error };
  done();
  return { ok: "Routine saved." };
}

export async function setRoutineEnabled(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const routine = await prisma.routine.findFirst({
    where: { id: String(formData.get("id") ?? ""), userId: user.id },
  });
  if (!routine) return;
  const enabled = formData.get("enabled") === "yes";
  await prisma.routine.update({
    where: { id: routine.id },
    data: {
      enabled,
      ...(enabled
        ? {
            nextRunAt: nextRun(
              routine.cadence as Cadence,
              routine.weekday,
              routine.time,
              new Date(),
            ),
            lastError: null,
          }
        : {}),
    },
  });
  await recordAudit(user, {
    action: enabled ? "routine.resume" : "routine.pause",
    summary: `${enabled ? "Resumed" : "Paused"} routine "${routine.name}"`,
    targetType: "Routine",
    targetId: routine.id,
  });
  done();
}

export async function deleteRoutine(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const routine = await prisma.routine.findFirst({
    where: { id: String(formData.get("id") ?? ""), userId: user.id },
  });
  if (!routine) return;
  await prisma.routine.delete({ where: { id: routine.id } });
  await recordAudit(user, {
    action: "routine.delete",
    summary: `Deleted routine "${routine.name}"`,
    targetType: "Routine",
    targetId: routine.id,
  });
  done();
}

/** Runs a routine now and opens the result as a chat. */
export async function runRoutineNow(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const routine = await prisma.routine.findFirst({
    where: { id: String(formData.get("id") ?? ""), userId: user.id },
  });
  if (!routine) return { error: "Routine not found." };
  if (!(await allow(`routine-now:${user.id}`, 10, 3600)))
    return { error: "You've run routines a lot this hour. Try again later." };
  const result = await runRoutine(routine.id, "manual");
  done();
  if (!result.ok || !result.chatId)
    return { error: result.error ?? "The run failed." };
  redirect(`/persona/assist/c/${result.chatId}`);
}

export async function addRule(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const text = z
    .string()
    .trim()
    .min(3, "Write the rule")
    .max(300)
    .safeParse(formData.get("text"));
  if (!text.success) return { error: text.error.issues[0]?.message };
  if (
    (await prisma.directive.count({
      where: { userId: user.id, kind: "RULE" },
    })) >= MAX_RULES
  )
    return { error: `You can have up to ${MAX_RULES} rules.` };
  const rule = await prisma.directive.create({
    data: {
      agencyId: user.agencyId,
      userId: user.id,
      kind: "RULE",
      text: text.data,
    },
  });
  await recordAudit(user, {
    action: "directive.rule",
    summary: `Added an Assist rule: "${text.data}"`,
    targetType: "Directive",
    targetId: rule.id,
  });
  done();
  return { ok: "Rule saved. Assist follows it in your chats and routines." };
}

const watchSchema = z.object({
  watchType: z.string().refine(isWatchType, "Choose what to watch"),
  carerId: z.string().max(64).optional(),
  packageId: z.string().max(64).optional(),
  hours: z.coerce.number().int().min(1).max(168).optional(),
  days: z.coerce.number().int().min(1).max(120).optional(),
});

export async function addWatch(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const parsed = watchSchema.safeParse(
    Object.fromEntries([...formData].filter(([, v]) => v !== "")),
  );
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const res = await createWatch(user, {
    ...parsed.data,
    watchType: parsed.data.watchType as WatchType,
  });
  if (!res.ok) return { error: res.error };
  done();
  return { ok: res.message };
}

/** Watch again: re-arm a watch that fired, from where things are now. */
export async function rewatch(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const w = await prisma.directive.findFirst({
    where: {
      id: String(formData.get("id") ?? ""),
      userId: user.id,
      kind: "WATCH",
    },
  });
  if (!w) return;
  let value = w.value;
  let text = w.text;
  if (
    (w.watchType === "RAPPORT_UP" || w.watchType === "RAPPORT_DOWN") &&
    w.carerId &&
    w.packageId
  ) {
    const pair = await rapportScore(user.agencyId, w.carerId, w.packageId);
    if (pair) {
      value = pair.rapport.score;
      text = text.replace(
        /\(now [^)]+\)$/,
        `(now ${rapportLevel(value).toLowerCase()})`,
      );
    }
  }
  await prisma.directive.update({
    where: { id: w.id },
    data: {
      status: "ACTIVE",
      value,
      text,
      // A close watch on check-ins looks only at visits from now on.
      ...(w.watchType === "NOT_CHECKED_IN" ? { createdAt: new Date() } : {}),
      triggeredAt: null,
      note: null,
      seenAt: null,
    },
  });
  await recordAudit(user, {
    action: "directive.rewatch",
    summary: `Watching again: "${text}"`,
    targetType: "Directive",
    targetId: w.id,
  });
  done();
}

export async function markSeen(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await prisma.directive.updateMany({
    where: { id: String(formData.get("id") ?? ""), userId: user.id },
    data: { seenAt: new Date() },
  });
  done();
  revalidatePath("/watchboard");
}

export async function deleteDirective(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const d = await prisma.directive.findFirst({
    where: { id: String(formData.get("id") ?? ""), userId: user.id },
  });
  if (!d) return;
  await prisma.directive.delete({ where: { id: d.id } });
  await recordAudit(user, {
    action: "directive.delete",
    summary: `Removed ${d.kind === "RULE" ? "a rule" : "a watch"}: "${d.text}"`,
    targetType: "Directive",
    targetId: d.id,
  });
  done();
}

/** Your mobile, for alert texts when the organisation turns them on (D70). */
export async function setMyPhone(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const raw = String(formData.get("phone") ?? "").trim();
  const phone = raw ? toE164(raw) : null;
  if (raw && !phone)
    return { error: "That doesn't look like a mobile number." };
  await prisma.user.update({ where: { id: user.id }, data: { phone } });
  await recordAudit(user, {
    action: "user.phone",
    summary: phone
      ? "Added a mobile for alert texts"
      : "Removed their mobile for alert texts",
    targetType: "User",
    targetId: user.id,
  });
  done();
  return {
    ok: phone
      ? "Saved. Alerts will be texted to this number."
      : "Removed. No alert texts.",
  };
}
