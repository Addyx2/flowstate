// Associate (D34): routines and directives.
//
// Routines are saved prompts Assist runs on a schedule, read-only, as their
// owner (persona rule 8: routines read, they don't write). Each run is saved
// as one of the owner's Assist chats, where they can carry on and approve
// changes, and emailed to them if they chose.
//
// Watches are directives that say "let me know when…". They're checked on the
// same schedule with plain rules, not AI: each says exactly why it fired.
import { hideObjectIds } from "./object-kinds";
import { logRound } from "./rounds";
import { AiError, AiNotSetUp, type Provider } from "./ai";
import { sendMessage } from "./assist-chats";
import { recordAudit } from "./audit";
import { CreditsRefused } from "./credits";
import { bestCheck, daysUntil, STATUTORY } from "./checks";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { sendToInbox } from "./inbox";
import { fmtRange, fullName } from "./format";
import { isOfficeRole } from "./permissions";
import { rapportLevel, rapportPairs } from "./qualifiers";
import { sendText } from "./sms";
import { nextRun, type Cadence } from "./schedule";
import { absoluteUrl } from "./url";

/** The scheduler only accepts a secret of at least 16 characters. */
export function schedulerConfigured(): boolean {
  return (process.env.CRON_SECRET ?? "").length >= 16;
}

// ── Routines ─────────────────────────────────────────────────────────────

const runTitle = (name: string, at: Date) =>
  `${name} · ${at.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;

/** Runs one routine as its owner, read-only. Manual runs don't move the schedule. */
export async function runRoutine(
  routineId: string,
  trigger: "schedule" | "manual",
  providers?: Provider[],
): Promise<{ ok: boolean; chatId?: string; error?: string }> {
  const routine = await prisma.routine.findUnique({ where: { id: routineId } });
  if (!routine) return { ok: false, error: "Routine not found" };
  const owner = await prisma.user.findUnique({ where: { id: routine.userId } });
  if (
    !owner ||
    owner.deactivatedAt ||
    !isOfficeRole(owner.role) ||
    owner.agencyId !== routine.agencyId
  ) {
    await prisma.routine.update({
      where: { id: routine.id },
      data: {
        enabled: false,
        lastStatus: "FAILED",
        lastError: "Paused: its owner no longer has access.",
        lastRunAt: new Date(),
      },
    });
    return { ok: false, error: "Its owner no longer has access" };
  }

  const startedAt = new Date();
  let chatId: string | undefined;
  let report = "";
  let error: string | undefined;
  try {
    const chat = await sendMessage(owner, null, routine.prompt, providers, {
      readOnly: true,
      title: runTitle(routine.name, startedAt),
      mode: "ASSOCIATE",
    });
    chatId = chat.id;
    report = chat.turns.at(-1)?.text ?? "";
  } catch (e) {
    console.error("associate: routine failed", routine.id, e);
    error =
      e instanceof CreditsRefused
        ? e.message
        : e instanceof AiNotSetUp ||
            (e instanceof AiError && (e.status === 401 || e.status === 403))
          ? "Assist isn't switched on yet."
          : "The run failed before it could finish.";
  }
  const ok = !error && report.trim().length > 0;

  await prisma.routine.update({
    where: { id: routine.id },
    data: {
      lastRunAt: startedAt,
      lastStatus: ok ? "OK" : "FAILED",
      lastError: ok ? null : (error ?? "Assist didn't produce a report."),
      ...(chatId ? { lastChatId: chatId } : {}),
      // Scheduled runs were moved on when they were claimed.
    },
  });

  await logRound(owner, {
    kind: "ROUTINE",
    title: routine.name,
    detail: ok
      ? hideObjectIds(report.trim())
      : (error ?? "Associate didn't produce a report."),
    ok,
    objectKind: routine.objectKind,
    objectId: routine.objectId,
    objectLabel: routine.objectLabel,
    chatId,
    at: startedAt,
  });

  if (ok && routine.emailResult && owner.email) {
    const link = await absoluteUrl(`/persona/c/${chatId}`);
    await sendEmail({
      to: owner.email,
      subject: `Flowstate Associate: ${routine.name}`,
      text: `${report.trim()}\n\n—\nOpen it in Flowstate to carry on, or to ask Assist to make a suggested change:\n${link}\n\nYou're getting this because you set up the routine "${routine.name}" in Persona → Associate.`,
    });
  }

  await recordAudit(owner, {
    action: "routine.run",
    summary: `${trigger === "manual" ? "Ran" : "Scheduled run of"} routine "${routine.name}"${ok ? "" : " (failed)"}`,
    targetType: "Routine",
    targetId: routine.id,
  });
  return {
    ok,
    chatId,
    error: ok ? undefined : (error ?? "Assist didn't produce a report."),
  };
}

/**
 * Runs routines that are due, then checks watches. Each routine is claimed by
 * moving its next run forward in a conditional update, so overlapping calls
 * can't run it twice.
 */
export async function runDue(
  options: {
    now?: Date;
    limit?: number;
    budgetMs?: number;
    providers?: Provider[];
  } = {},
) {
  const started = Date.now();
  const now = options.now ?? new Date();
  const due = await prisma.routine.findMany({
    // A demo's routines only run when someone presses the button: nobody asked to pay for them.
    where: {
      enabled: true,
      nextRunAt: { lte: now },
      agency: { demoForId: null },
    },
    orderBy: { nextRunAt: "asc" },
    take: options.limit ?? 5,
  });
  const ran: { id: string; ok: boolean }[] = [];
  for (const r of due) {
    if (Date.now() - started > (options.budgetMs ?? 35_000)) break; // the rest stay due
    const claimed = await prisma.routine.updateMany({
      where: { id: r.id, nextRunAt: r.nextRunAt, enabled: true },
      data: {
        nextRunAt: nextRun(r.cadence as Cadence, r.weekday, r.time, now),
      },
    });
    if (claimed.count === 0) continue;
    const result = await runRoutine(r.id, "schedule", options.providers);
    ran.push({ id: r.id, ok: result.ok });
  }
  const watches = await checkWatches(now);
  return { due: due.length, ran, watchesFired: watches.length };
}

// ── Watches ──────────────────────────────────────────────────────────────

export const WATCH_TYPES = {
  RAPPORT_UP: {
    label: "Rapport between a carer and a Package improves",
    needs: "pair",
  },
  RAPPORT_DOWN: {
    label: "Rapport between a carer and a Package drops",
    needs: "pair",
  },
  OPEN_SOON: {
    label: "A shift is still open close to its start",
    needs: "hours",
  },
  CHECK_EXPIRING: {
    label: "A DBS or right to work is about to expire",
    needs: "days",
  },
  NOT_CHECKED_IN: {
    label: "A visit isn't checked in on time",
    needs: "either",
  },
} as const;
export type WatchType = keyof typeof WATCH_TYPES;

/** How far rapport must move from where it was when the watch was set. */
export const RAPPORT_STEP = 10;

export function isWatchType(v: unknown): v is WatchType {
  return typeof v === "string" && Object.hasOwn(WATCH_TYPES, v);
}

export async function rapportScore(
  agencyId: string,
  carerId: string,
  packageId: string,
  now = new Date(),
) {
  const [pair] = await rapportPairs(agencyId, now, { carerId, packageId });
  return pair ?? null;
}

type WatchRow = {
  id: string;
  agencyId: string;
  watchType: string | null;
  carerId: string | null;
  packageId: string | null;
  value: number | null;
  createdAt?: Date;
};

/** Whether a watch has come true, and why, in words. Null if not (yet). */
export async function evaluateWatch(
  w: WatchRow,
  now = new Date(),
): Promise<string | null> {
  if (w.watchType === "RAPPORT_UP" || w.watchType === "RAPPORT_DOWN") {
    if (!w.carerId || !w.packageId || w.value === null) return null;
    const pair = await rapportScore(w.agencyId, w.carerId, w.packageId, now);
    if (!pair) return null;
    const moved = pair.rapport.score - w.value;
    const fired =
      w.watchType === "RAPPORT_UP"
        ? moved >= RAPPORT_STEP
        : moved <= -RAPPORT_STEP;
    if (!fired) return null;
    const now_ = rapportLevel(pair.rapport.score);
    const was = rapportLevel(w.value);
    return `Rapport between ${pair.carerName} and ${pair.packageName} has gone ${moved > 0 ? "up" : "down"}: ${now_ === was ? `still ${now_.toLowerCase()}` : `now ${now_.toLowerCase()}, was ${was.toLowerCase()}`}. ${pair.rapport.reasons.slice(0, 3).join("; ")}.`;
  }
  if (w.watchType === "NOT_CHECKED_IN") {
    // A booked visit for this carer or Package, started 15+ minutes ago since the watch was set, with no check-in.
    const since = w.createdAt ?? new Date(now.getTime() - 86_400_000);
    const late = await prisma.shift.findFirst({
      where: {
        agencyId: w.agencyId,
        status: "BOOKED",
        checkInAt: null,
        startAt: { gte: since, lte: new Date(now.getTime() - 15 * 60_000) },
        ...(w.packageId ? { packageId: w.packageId } : {}),
        ...(w.carerId ? { carerId: w.carerId } : {}),
      },
      include: { package: true, carer: true },
      orderBy: { startAt: "asc" },
    });
    if (!late) return null;
    return `The ${fmtRange(late.startAt, late.endAt)} visit at ${late.package.name}${late.carer ? ` (${fullName(late.carer)})` : ""} isn't checked in yet. Consider opening an attendance case.`;
  }
  if (w.watchType === "OPEN_SOON") {
    const hours = w.value ?? 24;
    const open = await prisma.shift.findMany({
      where: {
        agencyId: w.agencyId,
        status: "OPEN",
        startAt: { gt: now, lte: new Date(now.getTime() + hours * 3_600_000) },
        ...(w.packageId ? { packageId: w.packageId } : {}),
      },
      include: { package: true },
      orderBy: { startAt: "asc" },
      take: 4,
    });
    if (!open.length) return null;
    const list = open
      .slice(0, 3)
      .map((s) => `${s.package.name}, ${fmtRange(s.startAt, s.endAt)}`)
      .join("; ");
    return `${open.length > 3 ? "4 or more shifts are" : open.length === 1 ? "A shift is" : `${open.length} shifts are`} still open within ${hours} hours: ${list}.`;
  }
  if (w.watchType === "CHECK_EXPIRING") {
    const days = w.value ?? 30;
    const carers = await prisma.carer.findMany({
      where: {
        agencyId: w.agencyId,
        status: "ACTIVE",
        ...(w.carerId ? { id: w.carerId } : {}),
      },
      include: { checks: true },
    });
    const found: string[] = [];
    for (const c of carers) {
      for (const s of STATUTORY) {
        const check = bestCheck(c.checks, s.kind);
        if (!check?.expiresAt) continue;
        const left = daysUntil(check.expiresAt, now);
        if (left <= days)
          found.push(
            `${fullName(c)}'s ${s.label} ${left < 0 ? `expired ${-left} days ago` : left === 0 ? "expires today" : `expires in ${left} days`}`,
          );
      }
    }
    if (!found.length) return null;
    return `${found.slice(0, 3).join("; ")}${found.length > 3 ? `, and ${found.length - 3} more` : ""}. See Workforce → Onboarding → Checks and expiry.`;
  }
  return null;
}

/** Checks every active watch; those that came true fire once and tell their owner. */
export async function checkWatches(now = new Date()): Promise<string[]> {
  const watches = await prisma.directive.findMany({
    where: { kind: "WATCH", status: "ACTIVE" },
    include: { user: { include: { agency: true } } },
    take: 500,
  });
  const fired: string[] = [];
  for (const w of watches) {
    if (w.user.deactivatedAt || !isOfficeRole(w.user.role)) continue;
    let note: string | null = null;
    try {
      note = await evaluateWatch(w, now);
    } catch (e) {
      console.error("associate: watch failed", w.id, e);
    }
    if (!note) continue;
    const { count } = await prisma.directive.updateMany({
      where: { id: w.id, status: "ACTIVE" },
      data: { status: "TRIGGERED", triggeredAt: now, note, seenAt: null },
    });
    if (!count) continue;
    fired.push(w.id);
    const [wp, wc] = await Promise.all([
      w.packageId
        ? prisma.package.findUnique({
            where: { id: w.packageId },
            select: { id: true, name: true },
          })
        : null,
      w.carerId
        ? prisma.carer.findUnique({
            where: { id: w.carerId },
            select: { id: true, firstName: true, lastName: true },
          })
        : null,
    ]);
    await logRound(w.user, {
      kind: "WATCH",
      title: w.text
        .replace(/^Let me know when /, "")
        .replace(/^./, (m) => m.toUpperCase()),
      detail: note,
      ...(wp
        ? { objectKind: "package", objectId: wp.id, objectLabel: wp.name }
        : wc
          ? {
              objectKind: "carer",
              objectId: wc.id,
              objectLabel: `${wc.firstName} ${wc.lastName}`,
            }
          : {}),
      at: now,
    });
    // Always shown in Flowstate (the Watchboard); the organisation chooses the other channels (D70).
    const link = await absoluteUrl("/persona/associate");
    await sendToInbox(w.agencyId, {
      key: `watch:${w.id}`,
      from: "associate",
      title: note,
      body: `You asked: "${w.text}"`,
      href: "/persona/associate",
      userId: w.userId,
      email: "nobody", // its own email is below, when the organisation wants one
    });
    if (w.user.agency.notifyEmail && w.user.email) {
      await sendEmail({
        to: w.user.email,
        subject: `Flowstate: ${w.text}`,
        text: `${note}\n\nYou asked: "${w.text}"\n\nSee it in Flowstate: ${link}\n\nThis watch has done its job. You can watch again from Persona → Associate.`,
      });
    }
    if (w.user.agency.notifyText && w.user.phone) {
      await sendText({
        agencyId: w.agencyId,
        to: w.user.phone,
        body: `Flowstate: ${note} ${link}`,
      });
    }
  }
  return fired;
}
