// UK bank holidays from GOV.UK (carried over from Pleasant). The public feed
// is fetched daily by /api/cron/bank-holidays and stored; until the first
// fetch, a built-in England and Wales list is used.
import { prisma } from "@/lib/db";

export const DIVISIONS = {
  "england-and-wales": "England and Wales",
  scotland: "Scotland",
  "northern-ireland": "Northern Ireland",
} as const;
export type Division = keyof typeof DIVISIONS;

export function isDivision(value: unknown): value is Division {
  return typeof value === "string" && Object.hasOwn(DIVISIONS, value);
}

/** England and Wales, used only until GOV.UK has been reached once. */
const BUILT_IN: { date: string; title: string }[] = [
  ["2026-01-01", "New Year’s Day"],
  ["2026-04-03", "Good Friday"],
  ["2026-04-06", "Easter Monday"],
  ["2026-05-04", "Early May bank holiday"],
  ["2026-05-25", "Spring bank holiday"],
  ["2026-08-31", "Summer bank holiday"],
  ["2026-12-25", "Christmas Day"],
  ["2026-12-28", "Boxing Day"],
  ["2027-01-01", "New Year’s Day"],
  ["2027-03-26", "Good Friday"],
  ["2027-03-29", "Easter Monday"],
  ["2027-05-03", "Early May bank holiday"],
  ["2027-05-31", "Spring bank holiday"],
  ["2027-08-30", "Summer bank holiday"],
  ["2027-12-27", "Christmas Day"],
  ["2027-12-28", "Boxing Day"],
].map(([date, title]) => ({ date, title }));

const FEED_URL = () =>
  process.env.BANK_HOLIDAYS_URL ?? "https://www.gov.uk/bank-holidays.json";

export interface FeedHoliday {
  division: Division;
  date: string;
  title: string;
}

/** Reads GOV.UK's bank-holidays.json, keeping only well-formed events. */
export function parseFeed(json: unknown): FeedHoliday[] {
  if (!json || typeof json !== "object") return [];
  const out: FeedHoliday[] = [];
  for (const division of Object.keys(DIVISIONS) as Division[]) {
    const events = (json as Record<string, { events?: unknown }>)[division]
      ?.events;
    if (!Array.isArray(events)) continue;
    for (const e of events) {
      if (
        e &&
        typeof e.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        typeof e.title === "string"
      ) {
        out.push({ division, date: e.date, title: e.title.slice(0, 120) });
      }
    }
  }
  return out;
}

/** Fetches the GOV.UK feed and replaces the stored calendar. */
export async function refreshBankHolidays(): Promise<{
  ok: boolean;
  count: number;
  error?: string;
}> {
  try {
    const res = await fetch(FEED_URL(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok)
      return { ok: false, count: 0, error: `GOV.UK answered ${res.status}` };
    const holidays = parseFeed(await res.json());
    if (holidays.length === 0)
      return {
        ok: false,
        count: 0,
        error: "The GOV.UK feed had no bank holidays in it",
      };
    await prisma.$transaction([
      prisma.bankHoliday.deleteMany({}),
      prisma.bankHoliday.createMany({ data: holidays, skipDuplicates: true }),
    ]);
    return { ok: true, count: holidays.length };
  } catch (error) {
    return {
      ok: false,
      count: 0,
      error: error instanceof Error ? error.message : "Couldn't reach GOV.UK",
    };
  }
}

/** A day as "YYYY-MM-DD" in UK time, to compare with the calendar. */
export function ukDayKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export interface BankHolidayCalendar {
  /** date → name */
  days: Map<string, string>;
  /** When GOV.UK was last reached; null while using the built-in list. */
  fetchedAt: Date | null;
}

/** The bank holidays for a nation: GOV.UK's once fetched, otherwise the built-in list. */
export async function bankHolidays(
  division: string,
): Promise<BankHolidayCalendar> {
  const rows = await prisma.bankHoliday
    .findMany({ where: { division }, orderBy: { date: "asc" } })
    .catch(() => []);
  if (rows.length > 0) {
    return {
      days: new Map(rows.map((r) => [r.date, r.title])),
      fetchedAt: rows.reduce(
        (a, r) => (r.fetchedAt > a ? r.fetchedAt : a),
        rows[0].fetchedAt,
      ),
    };
  }
  return {
    days: new Map(BUILT_IN.map((h) => [h.date, h.title])),
    fetchedAt: null,
  };
}

export async function agencyBankHolidays(
  agencyId: string,
): Promise<BankHolidayCalendar> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { bankHolidayDivision: true },
  });
  return bankHolidays(agency?.bankHolidayDivision ?? "england-and-wales");
}
