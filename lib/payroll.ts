// Payroll export (D41): each carer's hours for a pay period, to hand to the
// provider's payroll or accountant. Hours only: no pay rates, no pay, and no
// claim about minimum wage. Agency workers are left out (their agency pays).
//
// A visit counts once completed. Planned hours are the visit's planned time
// less its break (what Invoice bills); actual hours come from check-in and
// check-out, where both exist. A visit counts as weekday, weekend or bank
// holiday by the UK day it starts.
import { prisma } from "./db";
import { csvCell } from "./csv";
import { fullName } from "./format";
import { agencyBankHolidays, ukDayKey } from "./integrations/bank-holidays";
import { billableMinutes } from "./invoices";

export type DayKind = "weekday" | "weekend" | "bankHoliday";

export interface PayVisit {
  shiftId: string;
  carerId: string;
  startAt: Date;
  endAt: Date;
  breakMins: number;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  packageName: string;
}

export interface CarerHours {
  carerId: string;
  name: string;
  visits: number;
  plannedMinutes: number;
  /** Visits with both check-in and check-out. */
  actualMinutes: number;
  actualVisits: number;
  /** Planned minutes split by the kind of day the visit starts on. */
  byDay: Record<DayKind, number>;
}

/** Actual minutes from check-in to check-out, less the break; null without both. */
export function actualMinutes(
  v: Pick<PayVisit, "checkInAt" | "checkOutAt" | "breakMins">,
): number | null {
  if (!v.checkInAt || !v.checkOutAt || v.checkOutAt <= v.checkInAt) return null;
  return Math.max(
    0,
    Math.round((v.checkOutAt.getTime() - v.checkInAt.getTime()) / 60_000) -
      Math.max(0, v.breakMins),
  );
}

export function dayKind(startAt: Date, bankHolidays: Set<string>): DayKind {
  if (bankHolidays.has(ukDayKey(startAt))) return "bankHoliday";
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
  }).format(startAt);
  return weekday === "Sat" || weekday === "Sun" ? "weekend" : "weekday";
}

/** Adds up each carer's visits. Pure. */
export function summarise(
  visits: PayVisit[],
  names: Map<string, string>,
  bankHolidays: Set<string>,
): CarerHours[] {
  const by = new Map<string, CarerHours>();
  for (const v of visits) {
    const row = by.get(v.carerId) ?? {
      carerId: v.carerId,
      name: names.get(v.carerId) ?? "Unknown carer",
      visits: 0,
      plannedMinutes: 0,
      actualMinutes: 0,
      actualVisits: 0,
      byDay: { weekday: 0, weekend: 0, bankHoliday: 0 },
    };
    const planned = billableMinutes(v);
    row.visits++;
    row.plannedMinutes += planned;
    row.byDay[dayKind(v.startAt, bankHolidays)] += planned;
    const actual = actualMinutes(v);
    if (actual !== null) {
      row.actualMinutes += actual;
      row.actualVisits++;
    }
    by.set(v.carerId, row);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A pay period's completed visits by our own carers, and past visits not yet completed. */
export async function payPeriod(agencyId: string, from: Date, to: Date) {
  const [done, unfinished, carers, holidays] = await Promise.all([
    prisma.shift.findMany({
      where: {
        agencyId,
        status: "COMPLETED",
        carerId: { not: null },
        startAt: { gte: from, lt: to },
      },
      include: { package: true },
      orderBy: { startAt: "asc" },
    }),
    prisma.shift.findMany({
      where: {
        agencyId,
        status: "BOOKED",
        carerId: { not: null },
        startAt: { gte: from, lt: to },
        endAt: { lt: new Date() },
      },
      include: { package: true, carer: true },
      orderBy: { startAt: "asc" },
    }),
    prisma.carer.findMany({
      where: { agencyId },
      select: { id: true, firstName: true, lastName: true },
    }),
    agencyBankHolidays(agencyId),
  ]);
  const names = new Map(carers.map((c) => [c.id, fullName(c)]));
  const visits: PayVisit[] = done.map((s) => ({
    shiftId: s.id,
    carerId: s.carerId!,
    startAt: s.startAt,
    endAt: s.endAt,
    breakMins: s.breakMins,
    checkInAt: s.checkInAt,
    checkOutAt: s.checkOutAt,
    packageName: s.package.name,
  }));
  const bankHolidays = new Set(holidays.days.keys());
  return {
    visits,
    rows: summarise(visits, names, bankHolidays),
    unfinished,
    names,
    bankHolidays,
  };
}

const h = (minutes: number) => (minutes / 60).toFixed(2);

/** One row per carer. */
export function carersCsv(rows: CarerHours[], from: Date, to: Date): string {
  const day = (d: Date) =>
    d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const last = new Date(to.getTime() - 1);
  const header = [
    "period_from",
    "period_to",
    "carer",
    "visits",
    "planned_hours",
    "actual_hours",
    "visits_with_check_in_out",
    "weekday_hours",
    "weekend_hours",
    "bank_holiday_hours",
  ];
  const lines = rows.map((r) =>
    [
      day(from),
      day(last),
      r.name,
      r.visits,
      h(r.plannedMinutes),
      h(r.actualMinutes),
      r.actualVisits,
      h(r.byDay.weekday),
      h(r.byDay.weekend),
      h(r.byDay.bankHoliday),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}

/** One row per visit, so every hour can be traced. */
export function visitsCsv(
  visits: PayVisit[],
  names: Map<string, string>,
  bankHolidays: Set<string>,
): string {
  const day = (d: Date) =>
    d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const time = (d: Date | null) =>
    d
      ? d.toLocaleTimeString("en-GB", {
          timeZone: "Europe/London",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
  const header = [
    "carer",
    "date",
    "package",
    "planned_start",
    "planned_end",
    "break_mins",
    "planned_hours",
    "checked_in",
    "checked_out",
    "actual_hours",
    "day",
  ];
  const kind: Record<DayKind, string> = {
    weekday: "weekday",
    weekend: "weekend",
    bankHoliday: "bank holiday",
  };
  const lines = visits.map((v) => {
    const actual = actualMinutes(v);
    return [
      names.get(v.carerId) ?? "",
      day(v.startAt),
      v.packageName,
      time(v.startAt),
      time(v.endAt),
      v.breakMins,
      h(billableMinutes(v)),
      time(v.checkInAt),
      time(v.checkOutAt),
      actual === null ? "" : h(actual),
      kind[dayKind(v.startAt, bankHolidays)],
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
