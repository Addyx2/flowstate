// Invoices to councils and clients, generated from Packages (D38).
//
// One invoice per Package per period, from its completed visits not already
// on another invoice (a void invoice frees them). A visit is billed for its
// planned (commissioned) time less any break, at the Package's hourly rate.
// Check-in and check-out are shown beside it so a difference is visible, but
// never billed by itself. Money is in whole pence. Lines carry times and money
// only, never care detail (scope.md).
import { prisma } from "./db";
import { csvCell } from "./csv";

export type InvoiceStatus = "DRAFT" | "ISSUED" | "PAID" | "VOID";
export const PAYMENT_DAYS = 30;

export const STATUS = {
  DRAFT: { tone: "muted", label: "Draft" },
  ISSUED: { tone: "info", label: "Issued" },
  PAID: { tone: "ok", label: "Paid" },
  VOID: { tone: "muted", label: "Void" },
} as const;

/** Planned minutes less the break: what a visit is billed for. */
export function billableMinutes(v: {
  startAt: Date;
  endAt: Date;
  breakMins: number;
}): number {
  return Math.max(
    0,
    Math.round((v.endAt.getTime() - v.startAt.getTime()) / 60_000) -
      Math.max(0, v.breakMins),
  );
}

/** Minutes × an hourly rate in pence, rounded to the penny. */
export function amountPence(minutes: number, ratePence: number): number {
  return Math.round((minutes * ratePence) / 60);
}

export function toPence(
  rate: { toString(): string } | number | null | undefined,
): number | null {
  if (rate === null || rate === undefined) return null;
  const n = Number(rate.toString());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export const money = (pence: number) =>
  `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const hours = (minutes: number) =>
  `${(minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 })}h`;

/** A calendar month in UK time ("2026-11"): its first instant and the first instant of the next. */
export function ukMonth(ym: string): { start: Date; end: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return {
    start: ukMidnight(y, mo, 1),
    end: mo === 12 ? ukMidnight(y + 1, 1, 1) : ukMidnight(y, mo + 1, 1),
  };
}

/** A "YYYY-MM-DD" date as 00:00 in London; null if it isn't a real date. */
export function ukDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ukMidnight(y, mo, d);
}

/** 00:00 in London on a date, whether it's GMT or BST then. */
export function ukMidnight(y: number, mo: number, d: number): Date {
  const utc = Date.UTC(y, mo - 1, d);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date(utc)),
  );
  return new Date(utc - hour * 3_600_000);
}

/** Completed visits for a Package in a period that aren't on a live invoice. */
export async function billableVisits(
  agencyId: string,
  packageId: string,
  from: Date,
  to: Date,
) {
  return prisma.shift.findMany({
    where: {
      agencyId,
      packageId,
      status: "COMPLETED",
      startAt: { gte: from, lt: to },
      invoiceLines: { none: { invoice: { status: { not: "VOID" } } } },
    },
    orderBy: { startAt: "asc" },
  });
}

export async function nextNumber(
  agencyId: string,
  periodStart: Date,
): Promise<string> {
  const ym = periodStart
    .toLocaleDateString("en-CA", { timeZone: "Europe/London" })
    .slice(0, 7)
    .replace("-", "");
  const prefix = `INV-${ym}-`;
  const last = await prisma.invoice.findFirst({
    where: { agencyId, number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const n = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

export interface GenerateResult {
  created: {
    id: string;
    number: string;
    packageName: string;
    totalPence: number;
  }[];
  noRate: string[];
}

/** Draft invoices for every Package with billable visits in the period. */
export async function generateInvoices(
  agencyId: string,
  from: Date,
  to: Date,
  userId: string | null,
): Promise<GenerateResult> {
  // Packages funded by contracts are billed per payer instead (D75).
  const packages = await prisma.package.findMany({
    where: {
      agencyId,
      contracts: {
        none: {
          startsOn: { lt: to },
          OR: [{ endsOn: null }, { endsOn: { gte: from } }],
        },
      },
    },
    orderBy: { name: "asc" },
  });
  const result: GenerateResult = { created: [], noRate: [] };
  for (const pkg of packages) {
    const visits = await billableVisits(agencyId, pkg.id, from, to);
    if (!visits.length) continue;
    const ratePence = toPence(pkg.hourlyRate);
    if (!ratePence) {
      result.noRate.push(pkg.name);
      continue;
    }
    const lines = visits.map((v) => {
      const minutes = billableMinutes(v);
      return {
        shiftId: v.id,
        startAt: v.startAt,
        endAt: v.endAt,
        minutes,
        ratePence,
        amountPence: amountPence(minutes, ratePence),
      };
    });
    // Two people generating at once could pick the same number: try again with the next.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const invoice = await prisma.invoice.create({
          data: {
            agencyId,
            number: await nextNumber(agencyId, from),
            packageId: pkg.id,
            billTo: pkg.fundingBody?.trim() || `${pkg.name} (privately funded)`,
            periodStart: from,
            periodEnd: to,
            minutes: lines.reduce((n, l) => n + l.minutes, 0),
            totalPence: lines.reduce((n, l) => n + l.amountPence, 0),
            createdById: userId,
            lines: { create: lines },
          },
        });
        result.created.push({
          id: invoice.id,
          number: invoice.number,
          packageName: pkg.name,
          totalPence: invoice.totalPence,
        });
        break;
      } catch (error) {
        if ((error as { code?: string }).code !== "P2002" || attempt === 4)
          throw error;
      }
    }
  }
  return result;
}

/** The changes allowed from each status. */
export const NEXT: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT: ["ISSUED"],
  ISSUED: ["PAID", "VOID"],
  PAID: [],
  VOID: [],
};

export function invoiceCsv(inv: {
  number: string;
  billTo: string;
  reference?: string | null;
  package: { name: string };
  lines: {
    startAt: Date;
    endAt: Date;
    minutes: number;
    ratePence: number;
    tier?: string | null;
    feePence?: number;
    amountPence: number;
  }[];
}): string {
  const day = (d: Date) =>
    d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const time = (d: Date) =>
    d.toLocaleTimeString("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      minute: "2-digit",
    });
  const header = [
    "invoice",
    "bill_to",
    "reference",
    "package",
    "date",
    "start",
    "end",
    "hours",
    "rate",
    "tier",
    "visit_fee",
    "amount",
  ];
  const rows = inv.lines.map((l) =>
    [
      inv.number,
      inv.billTo,
      inv.reference ?? "",
      inv.package.name,
      day(l.startAt),
      time(l.startAt),
      time(l.endAt),
      (l.minutes / 60).toFixed(2),
      (l.ratePence / 100).toFixed(2),
      l.tier ?? "",
      ((l.feePence ?? 0) / 100).toFixed(2),
      (l.amountPence / 100).toFixed(2),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\r\n") + "\r\n";
}
