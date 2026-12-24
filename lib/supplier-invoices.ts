// Invoices from supply agencies (D40), checked against what we confirmed:
// the hours their workers did in the period (Supply → Manage, D39), and what
// those hours cost at the agreed rate. A difference is shown, never settled
// by itself: a person approves, queries or pays.
import { prisma } from "./db";
import { amountPence } from "./invoices";

/** Pennies of rounding allowed between their total and ours. */
export const ROUNDING_PENCE = 50;

export type SupplierInvoiceStatus =
  | "RECEIVED"
  | "APPROVED"
  | "QUERIED"
  | "PAID";
export const SUPPLIER_LABEL: Record<
  SupplierInvoiceStatus,
  { label: string; tone: "info" | "ok" | "warn" | "muted" }
> = {
  RECEIVED: { label: "To check", tone: "info" },
  APPROVED: { label: "Approved", tone: "ok" },
  QUERIED: { label: "Queried", tone: "warn" },
  PAID: { label: "Paid", tone: "muted" },
};
export const SUPPLIER_NEXT: Record<
  SupplierInvoiceStatus,
  SupplierInvoiceStatus[]
> = {
  RECEIVED: ["APPROVED", "QUERIED"],
  QUERIED: ["APPROVED"],
  APPROVED: ["PAID"],
  PAID: [],
};

/** Visits an agency's workers did in a period, with the hours we confirmed. */
export function confirmedVisits(
  agencyId: string,
  supplyAgencyId: string,
  from: Date,
  to: Date,
) {
  return prisma.supplyRequest.findMany({
    where: {
      agencyId,
      supplyAgencyId,
      status: "DONE",
      shift: { startAt: { gte: from, lt: to } },
    },
    include: { shift: { include: { package: true } } },
    orderBy: { shift: { startAt: "asc" } },
  });
}

export interface InvoiceCheck {
  confirmedMinutes: number;
  /** What the confirmed hours cost at the agreed rate; null without a rate. */
  expectedPence: number | null;
  minutesDiff: number;
  penceDiff: number | null;
  matches: boolean;
}

/** Their invoice against our confirmed hours (and agreed rate). Positive differences mean they billed more. */
export function checkInvoice(
  invoiced: { minutes: number; amountPence: number },
  confirmedMinutes: number,
  ratePence: number | null,
): InvoiceCheck {
  const expectedPence = ratePence
    ? amountPence(confirmedMinutes, ratePence)
    : null;
  const minutesDiff = invoiced.minutes - confirmedMinutes;
  const penceDiff =
    expectedPence === null ? null : invoiced.amountPence - expectedPence;
  return {
    confirmedMinutes,
    expectedPence,
    minutesDiff,
    penceDiff,
    matches:
      minutesDiff === 0 &&
      (penceDiff === null || Math.abs(penceDiff) <= ROUNDING_PENCE),
  };
}
