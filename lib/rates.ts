// Pricing and funding rules for Payers and contracts (D75). Pure: no database.
import { billableMinutes, ukDate, ukMidnight, ukMonth } from "./invoices";


export const PAYER_KINDS = {
  COUNCIL: "Council",
  NHS: "NHS (e.g. continuing healthcare)",
  PRIVATE: "The person (self-funded)",
  FAMILY: "Family or representative",
  INSURER: "Insurer",
  OTHER: "Other",
} as const;
export const PAYMENT_METHODS = {
  BACS: "Bank transfer",
  DIRECT_DEBIT: "Direct debit",
  CARD: "Card",
  MANUAL: "Manual",
} as const;
export const SEND_BY = { EMAIL: "Email", POST: "Post" } as const;
export const CYCLES = {
  WEEKLY: "Weekly",
  FOUR_WEEKLY: "Every four weeks",
  MONTHLY: "Monthly",
} as const;
export type Cycle = keyof typeof CYCLES;
export const isCycle = (c: unknown): c is Cycle =>
  typeof c === "string" && c in CYCLES;

const ukDay = (d: Date) =>
  d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const ukWeekday = (d: Date) => new Date(`${ukDay(d)}T12:00:00Z`).getUTCDay(); // 0 Sunday

export type Tier = "Weekday" | "Weekend" | "Bank holiday";
/** Bank holidays are the organisation's nation's ("YYYY-MM-DD" in UK time; lib/integrations/bank-holidays). */
export function tierFor(start: Date, bankHolidays: Set<string>): Tier {
  if (bankHolidays.has(ukDay(start))) return "Bank holiday";
  const wd = ukWeekday(start);
  return wd === 0 || wd === 6 ? "Weekend" : "Weekday";
}

export interface Card {
  weekdayPence: number;
  weekendPence: number | null;
  bankHolidayPence: number | null;
  minMinutes: number;
  roundTo: number;
  visitFeePence: number;
}

/** Planned time less break, at least the minimum, rounded up. */
export function chargedMinutes(
  card: Pick<Card, "minMinutes" | "roundTo">,
  visit: { startAt: Date; endAt: Date; breakMins: number },
) {
  const base = Math.max(card.minMinutes, billableMinutes(visit));
  const step = Math.max(1, card.roundTo);
  return Math.ceil(base / step) * step;
}

/** What one visit costs on a rate card. */
export function priceVisit(
  card: Card,
  visit: { startAt: Date; endAt: Date; breakMins: number },
  bankHolidays: Set<string>,
) {
  const tier = tierFor(visit.startAt, bankHolidays);
  const ratePence =
    tier === "Bank holiday"
      ? (card.bankHolidayPence ?? card.weekendPence ?? card.weekdayPence)
      : tier === "Weekend"
        ? (card.weekendPence ?? card.weekdayPence)
        : card.weekdayPence;
  const minutes = chargedMinutes(card, visit);
  const feePence = card.visitFeePence;
  return {
    tier,
    minutes,
    ratePence,
    feePence,
    amountPence: Math.round((minutes * ratePence) / 60) + feePence,
  };
}

/** Monday 00:00 (London) of the week holding a date. */
export function weekStart(d: Date): Date {
  const [y, m, day] = ukDay(d).split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const wd = (ukWeekday(d) + 6) % 7; // Monday 0
  const monday = new Date(Date.UTC(y, m - 1, day - wd));
  return ukMidnight(
    monday.getUTCFullYear(),
    monday.getUTCMonth() + 1,
    monday.getUTCDate(),
  );
}
const addDays = (d: Date, n: number) => {
  const [y, m, day] = ukDay(d).split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return ukMidnight(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};

/** The billing period for a cycle that holds a date ("YYYY-MM-DD"). */
export function periodFor(
  cycle: Cycle,
  ymd: string,
): { start: Date; end: Date } | null {
  const d = ukDate(ymd);
  if (!d) return null;
  if (cycle === "MONTHLY") return ukMonth(ymd.slice(0, 7));
  const start = weekStart(d);
  return { start, end: addDays(start, cycle === "WEEKLY" ? 7 : 28) };
}

export interface FundingContract {
  id: string;
  priority: number;
  weeklyMinutes: number | null;
  startsOn: Date;
  endsOn: Date | null;
}
export interface FundingVisit {
  id: string;
  startAt: Date;
  minutes: number;
  /** Already invoiced to this contract: keep it there. */
  contractId?: string | null;
}

const onDay = (c: FundingContract, at: Date) => {
  const day = ukDay(at);
  return (
    c.startsOn.toISOString().slice(0, 10) <= day &&
    (!c.endsOn || c.endsOn.toISOString().slice(0, 10) >= day)
  );
};

/**
 * Who pays for each visit. Week by week, in time order, a visit goes to the
 * first contract (by priority) running that day with room left in its weekly
 * hours; a contract with no hours set takes anything. A visit that fits
 * nowhere is unfunded (null): the office should look at it.
 */
export function allocate(
  visits: FundingVisit[],
  contracts: FundingContract[],
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const used = new Map<string, number>(); // `${week}|${contract}` → minutes
  const sorted = [...contracts].sort((a, b) => a.priority - b.priority);
  for (const v of [...visits].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime(),
  )) {
    const week = weekStart(v.startAt).toISOString();
    const take = (c: FundingContract) => {
      used.set(
        `${week}|${c.id}`,
        (used.get(`${week}|${c.id}`) ?? 0) + v.minutes,
      );
      out.set(v.id, c.id);
    };
    const kept = v.contractId
      ? sorted.find((c) => c.id === v.contractId)
      : undefined;
    if (kept) {
      take(kept);
      continue;
    }
    const fit = sorted.find(
      (c) =>
        onDay(c, v.startAt) &&
        (c.weeklyMinutes === null ||
          (used.get(`${week}|${c.id}`) ?? 0) + v.minutes <= c.weeklyMinutes),
    );
    if (fit) take(fit);
    else out.set(v.id, null);
  }
  return out;
}

/** Pounds as typed ("23.50") to pence; null if blank or not money. */
export function poundsToPence(v: unknown): number | null {
  const s = String(v ?? "")
    .trim()
    .replace(/^£/, "");
  if (!s) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
