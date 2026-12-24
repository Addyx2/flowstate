// Bid (D42): is a referral attainable with the carers we have?
//
// For each call slot the referral needs, on each of the first seven days from
// its start date, a carer counts when they have a DBS and right to work in
// date, live within MAX_MILES, have a free gap long enough for the visit
// inside the slot's window, and stay under their weekly hours limit with the
// new visits added. Plain rules, every exclusion with its reason, so the
// office can see why and judge for itself. Logistics only (scope.md).
import { bestCheck, expiryState, STATUTORY } from "./checks";
import { prisma } from "./db";
import { fullName } from "./format";
import { milesBetween } from "./geo";
import { ukDate } from "./invoices";

export const MAX_MILES = 5;
export const DAYS = 7;

export const SLOTS = {
  MORNING: { label: "Morning", from: 7, to: 10 },
  LUNCH: { label: "Lunch", from: 12, to: 14 },
  TEA: { label: "Tea", from: 16, to: 18 },
  BED: { label: "Bed", from: 19, to: 22 },
} as const;
export type Slot = keyof typeof SLOTS;
export const isSlot = (v: unknown): v is Slot =>
  typeof v === "string" && Object.hasOwn(SLOTS, v);

export interface CarerFacts {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  maxWeeklyHours: number;
  /** Why they can't be booked at all (e.g. "DBS expired"); empty if they can. */
  blockers: string[];
  /** Their booked shifts around the period. */
  busy: { startAt: Date; endAt: Date }[];
  /** Minutes already booked in the seven days. */
  weekMinutes: number;
}

export interface ReferralNeeds {
  lat: number | null;
  lng: number | null;
  slots: Slot[];
  minutesPerVisit: number;
  carersPerVisit: number;
  /** 00:00 UK time on each of the seven days. */
  days: Date[];
}

export interface SlotResult {
  slot: Slot;
  /** Free every day, nearest first. */
  everyDay: { id: string; name: string; miles: number }[];
  /** Free some days. */
  someDays: { id: string; name: string; miles: number; freeDays: number }[];
  excluded: { name: string; reason: string }[];
  verdict: "covered" | "partly" | "none";
}

export type Verdict = "attainable" | "partly" | "not yet";

/** Whether there's a free gap of `minutes` between `from` and `to`, given busy times. */
export function hasGap(
  busy: { startAt: Date; endAt: Date }[],
  from: Date,
  to: Date,
  minutes: number,
): boolean {
  const need = minutes * 60_000;
  let cursor = from.getTime();
  const inside = busy
    .filter((b) => b.endAt > from && b.startAt < to)
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  for (const b of inside) {
    if (b.startAt.getTime() - cursor >= need) return true;
    cursor = Math.max(cursor, b.endAt.getTime());
  }
  return to.getTime() - cursor >= need;
}

/** Each slot's carers, and the overall verdict. Pure. */
export function attainability(
  needs: ReferralNeeds,
  carers: CarerFacts[],
): { slots: SlotResult[]; verdict: Verdict; located: boolean } {
  const located = needs.lat !== null && needs.lng !== null;
  const slots = needs.slots.map((slot): SlotResult => {
    const w = SLOTS[slot];
    const everyDay: SlotResult["everyDay"] = [];
    const someDays: SlotResult["someDays"] = [];
    const excluded: SlotResult["excluded"] = [];
    for (const c of carers) {
      if (c.blockers.length) {
        excluded.push({ name: c.name, reason: c.blockers.join("; ") });
        continue;
      }
      const miles = located ? milesBetween(c, needs) : null;
      if (miles === null) {
        excluded.push({
          name: c.name,
          reason: located
            ? "their location isn't known"
            : "the referral's area isn't known",
        });
        continue;
      }
      if (miles > MAX_MILES) {
        excluded.push({
          name: c.name,
          reason: `${miles.toFixed(1)} miles away`,
        });
        continue;
      }
      // Hours: this slot's visits for the week (one carer per slot), on top of what they have.
      if (
        c.weekMinutes + DAYS * needs.minutesPerVisit >
        c.maxWeeklyHours * 60
      ) {
        excluded.push({
          name: c.name,
          reason: `would go over ${c.maxWeeklyHours} hours that week`,
        });
        continue;
      }
      const freeDays = needs.days.filter((d) =>
        hasGap(
          c.busy,
          new Date(d.getTime() + w.from * 3_600_000),
          new Date(d.getTime() + w.to * 3_600_000),
          needs.minutesPerVisit,
        ),
      ).length;
      const m = Math.round(miles * 10) / 10;
      if (freeDays === needs.days.length)
        everyDay.push({ id: c.id, name: c.name, miles: m });
      else if (freeDays > 0)
        someDays.push({ id: c.id, name: c.name, miles: m, freeDays });
      else
        excluded.push({
          name: c.name,
          reason: `already booked every ${w.label.toLowerCase()} that week`,
        });
    }
    everyDay.sort((a, b) => a.miles - b.miles);
    someDays.sort((a, b) => b.freeDays - a.freeDays || a.miles - b.miles);
    const verdict =
      everyDay.length >= needs.carersPerVisit
        ? "covered"
        : everyDay.length + someDays.length > 0
          ? "partly"
          : "none";
    return { slot, everyDay, someDays, excluded, verdict };
  });
  const verdict: Verdict =
    slots.length && slots.every((s) => s.verdict === "covered")
      ? "attainable"
      : slots.some((s) => s.verdict !== "none")
        ? "partly"
        : "not yet";
  return { slots, verdict, located };
}

/** The seven UK days from a start date. */
export function firstWeek(startDate: Date): Date[] {
  const ymd = startDate.toLocaleDateString("en-CA", {
    timeZone: "Europe/London",
  });
  return Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(`${ymd}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return ukDate(d.toISOString().slice(0, 10))!;
  });
}

/** Loads the facts and checks one referral. */
export async function assess(
  agencyId: string,
  r: {
    lat: number | null;
    lng: number | null;
    slots: string[];
    minutesPerVisit: number;
    carersPerVisit: number;
    startDate: Date;
  },
) {
  const days = firstWeek(r.startDate);
  const from = days[0]!;
  const to = new Date(days[DAYS - 1]!.getTime() + 86_400_000);
  const carers = await prisma.carer.findMany({
    where: { agencyId, status: "ACTIVE" },
    include: { checks: true },
  });
  const shifts = await prisma.shift.findMany({
    where: {
      agencyId,
      status: "BOOKED",
      carerId: { in: carers.map((c) => c.id) },
      startAt: { lt: to },
      endAt: { gt: from },
    },
    select: { carerId: true, startAt: true, endAt: true, breakMins: true },
  });
  const facts: CarerFacts[] = carers.map((c) => {
    const mine = shifts.filter((s) => s.carerId === c.id);
    const blockers = STATUTORY.flatMap((s) => {
      const state = expiryState(bestCheck(c.checks, s.kind), r.startDate);
      return state === "EXPIRED" || state === "MISSING"
        ? [`${s.label} ${state.toLowerCase()} by the start date`]
        : [];
    });
    return {
      id: c.id,
      name: fullName(c),
      lat: c.lat,
      lng: c.lng,
      maxWeeklyHours: c.maxWeeklyHours,
      blockers,
      busy: mine,
      weekMinutes: mine.reduce(
        (n, s) =>
          n +
          Math.max(
            0,
            Math.round((s.endAt.getTime() - s.startAt.getTime()) / 60_000) -
              s.breakMins,
          ),
        0,
      ),
    };
  });
  return attainability(
    {
      lat: r.lat,
      lng: r.lng,
      slots: r.slots.filter(isSlot),
      minutesPerVisit: r.minutesPerVisit,
      carersPerVisit: r.carersPerVisit,
      days,
    },
    facts,
  );
}
