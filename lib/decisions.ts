// The decision log (D91): each time someone is put on a shift, who Flowstate
// suggested at that moment, who was chosen, why, and how it went. It is written
// by the booking rules in lib/shifts.ts, so it covers every way of booking.
// It informs people; nothing here changes a suggestion by itself.
import type { Prisma } from "@prisma/client";

import { prisma } from "./db";
import type { AskWhy } from "./decision-words";
import { fullName } from "./format";
import type { Suggestion } from "./shifts";

/** Kept two years, then deleted. */
export const KEEP_DECISION_DAYS = 730;
/** More than this many minutes after the start counts as late. */
export const LATE_AFTER_MINS = 10;
const KEEP_OPTIONS = 5;

export type Ended = "TAKEN_OFF" | "SWAPPED" | "HANDED_OVER" | "CANCELLED" | "CARER_CANCELLED";

/** The first few who were clear, plus whoever was chosen; and where they came. */
export function optionsKept(suggestions: Suggestion[], carerId: string) {
  const clear = suggestions.filter((s) => !s.blockers.length);
  const rankOf = (s: Suggestion) => {
    const i = clear.indexOf(s);
    return i < 0 ? null : i + 1;
  };
  const chosen = suggestions.find((s) => s.carerId === carerId);
  const kept = clear.slice(0, KEEP_OPTIONS);
  if (chosen && !kept.includes(chosen)) kept.push(chosen);
  return {
    clearCount: clear.length,
    rank: chosen ? rankOf(chosen) : null,
    options: kept.map((s) => ({ carerId: s.carerId, rank: rankOf(s), score: s.score, rapport: s.rapport, reasons: s.reasons, blockers: s.blockers })),
  };
}

/** The booking has stopped being theirs. */
export async function endDecision(shiftId: string, how: Ended, now = new Date()) {
  try {
    await prisma.decision.updateMany({ where: { shiftId, endedAt: null }, data: { endedHow: how, endedAt: now } });
  } catch (error) {
    console.error("decisions: not ended", shiftId, error);
  }
}

/** Writes down who was chosen. The booking has already happened, so a failure here never undoes it. */
export async function recordDecision(shiftId: string, via: string, suggest: () => Promise<Suggestion[]>) {
  try {
    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift?.carerId || shift.status !== "BOOKED") return;
    const { options, ...rest } = optionsKept(await suggest(), shift.carerId);
    const { agencyId, packageId, carerId, startAt, endAt } = shift;
    await prisma.decision.create({ data: { agencyId, shiftId, packageId, carerId, startAt, endAt, via, ...rest, options: { create: options } } });
  } catch (error) {
    console.error("decisions: not recorded", shiftId, error);
  }
}

/** What to ask after a change: only when someone else was suggested first, and only about a booking made just now. */
export async function whyAsk(agencyId: string, shiftId: string, since: Date): Promise<AskWhy | undefined> {
  const d = await prisma.decision.findFirst({
    where: { agencyId, shiftId, endedAt: null, reason: null, createdAt: { gte: since } },
    include: { carer: true, options: { where: { rank: 1 }, include: { carer: true } } },
    orderBy: { createdAt: "desc" },
  });
  const first = d?.options[0]?.carer;
  return d && first && first.id !== d.carerId ? { id: d.id, chosen: fullName(d.carer), first: fullName(first) } : undefined;
}

export type Outcome = "COMING_UP" | "ON_TIME" | "LATE" | "NO_CHECK_IN" | "DONE" | Ended;

export const OUTCOMES: Record<Outcome, { label: string; tone: "ok" | "warn" | "info" | "muted" }> = {
  COMING_UP: { label: "Coming up", tone: "muted" },
  ON_TIME: { label: "On time", tone: "ok" },
  LATE: { label: "Late", tone: "warn" },
  NO_CHECK_IN: { label: "No check-in", tone: "warn" },
  DONE: { label: "Done", tone: "ok" },
  TAKEN_OFF: { label: "Taken off", tone: "muted" },
  SWAPPED: { label: "Asked to come off", tone: "warn" },
  HANDED_OVER: { label: "Given to someone else", tone: "muted" },
  CANCELLED: { label: "Shift cancelled", tone: "muted" },
  CARER_CANCELLED: { label: "Carer cancelled", tone: "warn" },
};

/** How it went. Worked out from the shift, so it's never out of date. */
export function outcomeOf(
  d: { endedHow: string | null; shift: { status: string; startAt: Date; endAt: Date; checkInAt: Date | null } },
  now = new Date(),
): Outcome {
  if (d.endedHow) return d.endedHow as Ended;
  const { status, startAt, endAt, checkInAt } = d.shift;
  if (status === "CANCELLED") return "CANCELLED";
  if (checkInAt) return Math.round((+checkInAt - +startAt) / 60_000) > LATE_AFTER_MINS ? "LATE" : "ON_TIME";
  if (status === "COMPLETED") return "DONE";
  return endAt < now ? "NO_CHECK_IN" : "COMING_UP";
}

/** Did they take the first suggestion? Null when nobody was clear, so there was none to take. */
export const tookFirst = (d: { rank: number | null; clearCount: number }) => (d.clearCount ? d.rank === 1 : null);

const include = { shift: true, package: true, carer: true, options: { include: { carer: true }, orderBy: { rank: "asc" } } } satisfies Prisma.DecisionInclude;

export const readDecisions = (agencyId: string, days: number, now = new Date()) =>
  prisma.decision.findMany({
    where: { agencyId, createdAt: { gte: new Date(+now - days * 86_400_000) } },
    include,
    orderBy: { createdAt: "desc" },
  });

export const pruneDecisions = (now = new Date()) =>
  prisma.decision.deleteMany({ where: { createdAt: { lt: new Date(+now - KEEP_DECISION_DAYS * 86_400_000) } } });
