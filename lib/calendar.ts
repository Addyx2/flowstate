// Where shifts sit on the rota calendar: days, times and overlaps, all in UK time.
import { fmtTime } from "./format";
import { londonDay } from "./time";

export const DAY_MINS = 1440;

export const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
};

export interface Segment {
  from: number;
  to: number;
  /** It started the day before, or ends the day after. */
  before: boolean;
  after: boolean;
}

/** The part of a shift that falls on a day, in minutes from midnight. Null when none does. */
export function segment(day: string, startAt: Date, endAt: Date): Segment | null {
  const first = londonDay(startAt);
  const last = londonDay(endAt);
  if (day < first || day > last) return null;
  const from = day === first ? minutes(fmtTime(startAt)) : 0;
  const to = day === last ? minutes(fmtTime(endAt)) : DAY_MINS;
  // Ending at midnight isn't a shift on the next day.
  if (to <= from) return null;
  return { from, to, before: day > first, after: day < last && endAt > startAt };
}

/** Stack what overlaps: each item's lane, and how many lanes the row needs. */
export function lanes(items: { id: string; from: number; to: number }[]): { lane: Map<string, number>; count: number } {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const i of [...items].sort((a, b) => a.from - b.from || a.to - b.to)) {
    let n = ends.findIndex((end) => end <= i.from);
    if (n < 0) n = ends.length;
    ends[n] = i.to;
    lane.set(i.id, n);
  }
  return { lane, count: Math.max(1, ends.length) };
}

/** Shifts that overlap another of the same carer's, and what each overlaps. */
export function clashes<T extends { id: string; carerId: string | null; startAt: Date; endAt: Date }>(shifts: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  const mine = new Map<string, T[]>();
  for (const s of shifts) if (s.carerId) mine.set(s.carerId, [...(mine.get(s.carerId) ?? []), s]);
  for (const list of mine.values())
    for (const a of list) {
      const hits = list.filter((b) => b.id !== a.id && a.startAt < b.endAt && b.startAt < a.endAt);
      if (hits.length) out.set(a.id, hits);
    }
  return out;
}

/** The same for a repeating week, where Sunday night runs into Monday. */
export function lineClashes(lines: { id: string; carerId: string | null; weekday: number; startTime: string; endTime: string }[]): Set<string> {
  const week = 7 * DAY_MINS;
  const spans = lines.filter((l) => l.carerId).map((l) => {
    const start = l.weekday * DAY_MINS + minutes(l.startTime);
    const end = l.weekday * DAY_MINS + minutes(l.endTime) + (l.endTime <= l.startTime ? DAY_MINS : 0);
    return { ...l, start, end };
  });
  const out = new Set<string>();
  for (const a of spans)
    for (const b of spans)
      if (a.id !== b.id && a.carerId === b.carerId && [-week, 0, week].some((w) => a.start < b.end + w && b.start + w < a.end)) out.add(a.id);
  return out;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).filter((_, i, all) => i === 0 || i === all.length - 1).join("");

export const hoursLabel = (mins: number) => `${Math.round((mins / 60) * 10) / 10}h`;
