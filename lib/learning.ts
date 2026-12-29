// What the decision log suggests changing (D95). It only ever suggests: an
// admin agrees, and can put it back. It looks at reasons people gave, not at
// who anyone is.
import { prisma } from "./db";
import type { Reason } from "./decision-words";
import { AMOUNTS, readTuning, TUNABLE, type Amount, type Tunable } from "./tuning";

const FROM_REASON: Partial<Record<Reason, Tunable>> = { TRAVEL: "travel", KNOWS_THEM: "rapport", SHARE_HOURS: "hours" };
export const NEEDS_DECISIONS = 20;
export const NEEDS_REASONS = 5;

export interface Lesson {
  what: Tunable;
  to: Amount;
  /** The evidence, in words. */
  because: string;
}

export function lessonsFrom(rows: { reason: string | null; rank: number | null; clearCount: number; createdAt: Date }[], tuningJson: unknown): Lesson[] {
  const tuning = readTuning(tuningJson);
  const out: Lesson[] = [];
  for (const [reason, what] of Object.entries(FROM_REASON) as [Reason, Tunable][]) {
    const { amount, since } = tuning[what];
    const next = AMOUNTS[AMOUNTS.indexOf(amount) + 1];
    // Only what happened since the last change counts towards another.
    const mine = rows.filter((r) => r.clearCount > 0 && (!since || r.createdAt > new Date(since)));
    const passed = mine.filter((r) => r.rank !== 1 && r.reason);
    const n = passed.filter((r) => r.reason === reason).length;
    if (!next || mine.length < NEEDS_DECISIONS || n < NEEDS_REASONS || n * 3 < passed.length) continue;
    out.push({ what, to: next, because: `Out of ${mine.length} bookings, someone else was chosen over the first suggestion with a reason ${passed.length} times. ${n} of those were for ${TUNABLE[what]}.` });
  }
  return out;
}

export async function lessonsFor(agencyId: string, now = new Date()): Promise<Lesson[]> {
  const [agency, rows] = await Promise.all([
    prisma.agency.findUniqueOrThrow({ where: { id: agencyId }, select: { suggestTuning: true } }),
    prisma.decision.findMany({ where: { agencyId, createdAt: { gte: new Date(+now - 90 * 86_400_000) } }, select: { reason: true, rank: true, clearCount: true, createdAt: true } }),
  ]);
  return lessonsFrom(rows, agency.suggestTuning);
}
