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
const MAX_ROUTINES = 10;
const MAX_RULES = 10;
const MAX_WATCHES = 20;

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
  if (
    (await prisma.routine.count({ where: { userId: user.id } })) >= MAX_ROUTINES
  )
    return { error: `You can have up to ${MAX_ROUTINES} routines.` };
  const r = parsed.data;
  const routine = await prisma.routine.create({
    data: {
      agencyId: user.agencyId,
      userId: user.id,
      ...r,
      nextRunAt: nextRun(r.cadence as Cadence, r.weekday, r.time, new Date()),
    },
  });
  await recordAudit(user, {
    action: "routine.create",
    summary: `Set up routine "${r.name}" (${describeSchedule(r.cadence as Cadence, r.weekday, r.time)})`,
    targetType: "Routine",
    targetId: routine.id,
  });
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
  if (
    (await prisma.directive.count({
      where: { userId: user.id, kind: "WATCH" },
    })) >= MAX_WATCHES
  )
    return { error: `You can have up to ${MAX_WATCHES} watches.` };
  const { watchType, carerId, packageId } = parsed.data;
  const carer = carerId
    ? await prisma.carer.findFirst({
        where: { id: carerId, agencyId: user.agencyId },
      })
    : null;
  const pkg = packageId
    ? await prisma.package.findFirst({
        where: { id: packageId, agencyId: user.agencyId },
      })
    : null;
  if ((carerId && !carer) || (packageId && !pkg))
    return { error: "Choose from the lists." };

  let text: string;
  let value: number | null = null;
  if (watchType === "RAPPORT_UP" || watchType === "RAPPORT_DOWN") {
    if (!carer || !pkg) return { error: "Choose a carer and a Package." };
    const pair = await rapportScore(user.agencyId, carer.id, pkg.id);
    if (!pair)
      return {
        error: `${fullName(carer)} and ${pkg.name} haven't worked together yet, so there's no rapport to watch. Add them to the team first.`,
      };
    value = pair.rapport.score;
    if (watchType === "RAPPORT_UP" && value > 100 - RAPPORT_STEP)
      return {
        error: `${fullName(carer)} and ${pkg.name} are already at ${value} out of 100, so it can't rise another ${RAPPORT_STEP}. Watch for a drop instead.`,
      };
    if (watchType === "RAPPORT_DOWN" && value < RAPPORT_STEP)
      return {
        error: `${fullName(carer)} and ${pkg.name} are at ${value}, so it can't drop another ${RAPPORT_STEP}. Watch for an improvement instead.`,
      };
    text = `Let me know when ${fullName(carer)} and ${pkg.name} have a ${watchType === "RAPPORT_UP" ? "better" : "worse"} rapport (now ${rapportLevel(value).toLowerCase()})`;
  } else if (watchType === "OPEN_SOON") {
    value = parsed.data.hours ?? 24;
    text = `Let me know when a shift${pkg ? ` for ${pkg.name}` : ""} is still open ${value} hours before it starts`;
  } else {
    value = parsed.data.days ?? 30;
    text = `Let me know when ${carer ? `${fullName(carer)}'s` : "anyone's"} DBS or right to work is within ${value} days of expiring`;
  }
  const watch = await prisma.directive.create({
    data: {
      agencyId: user.agencyId,
      userId: user.id,
      kind: "WATCH",
      text,
      watchType,
      carerId: carer?.id ?? null,
      packageId: pkg?.id ?? null,
      value,
    },
  });
  await recordAudit(user, {
    action: "directive.watch",
    summary: `Added a watch: "${text}"`,
    targetType: "Directive",
    targetId: watch.id,
  });
  done();
  return {
    ok: `Watching. ${WATCH_TYPES[watchType].label}: checked every 15 minutes.`,
  };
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
      text = text.replace(/\(now \d+\)$/, `(now ${value})`);
    }
  }
  await prisma.directive.update({
    where: { id: w.id },
    data: {
      status: "ACTIVE",
      value,
      text,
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
