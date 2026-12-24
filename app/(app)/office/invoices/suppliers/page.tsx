import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  buttonClass,
  Card,
  Empty,
  Field,
  ghostButtonClass,
  inputClass,
  Page,
  PageHeader,
  Tabs,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtRange } from "@/lib/format";
import { hours, money } from "@/lib/invoices";
import {
  checkInvoice,
  confirmedVisits,
  SUPPLIER_LABEL,
  SUPPLIER_NEXT,
  type SupplierInvoiceStatus,
} from "@/lib/supplier-invoices";

import { INVOICE_TABS } from "../tabs";
import { recordInvoice, setSupplierStatus } from "./actions";

export const metadata = { title: "Invoices from supply agencies" };
export const dynamic = "force-dynamic";

const monthOf = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
const signed = (n: number, fmt: (x: number) => string) =>
  n > 0 ? `${fmt(n)} more` : `${fmt(-n)} less`;

export default async function SupplierInvoicesPage() {
  const user = await requireAdmin();
  const [agencies, invoices] = await Promise.all([
    prisma.supplyAgency.findMany({
      where: { agencyId: user.agencyId },
      orderBy: [{ active: "desc" }, { rank: "asc" }],
    }),
    prisma.supplierInvoice.findMany({
      where: { agencyId: user.agencyId },
      include: { supplyAgency: true },
      orderBy: [{ status: "asc" }, { periodStart: "desc" }],
      take: 100,
    }),
  ]);
  const checked = await Promise.all(
    invoices.map(async (inv) => {
      const visits = await confirmedVisits(
        user.agencyId,
        inv.supplyAgencyId,
        inv.periodStart,
        inv.periodEnd,
      );
      const confirmed = visits.reduce((n, v) => n + (v.minutesWorked ?? 0), 0);
      return {
        inv,
        visits,
        check: checkInvoice(inv, confirmed, inv.supplyAgency.ratePence),
      };
    }),
  );
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 15);
  const defaultMonth = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;
  const verb = {
    APPROVED: "Approve",
    PAID: "Mark paid",
    QUERIED: "Query it",
    RECEIVED: "",
  } as const;

  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // INVOICE"
        title="Invoices"
        intro="Invoices from your supply agencies, each checked against the hours you confirmed for their workers that month, and what those hours cost at the agreed rate."
      />
      <Tabs tabs={INVOICE_TABS} active="/office/invoices/suppliers" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Invoices received" className="min-w-0 space-y-3">
          {checked.length === 0 ? (
            <Empty>
              No invoices from agencies yet. Record one when it arrives.
            </Empty>
          ) : null}
          {checked.map(({ inv, visits, check }) => {
            const s = SUPPLIER_LABEL[inv.status as SupplierInvoiceStatus];
            return (
              <Card key={inv.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-medium text-ink">
                      {inv.supplyAgency.name} · {inv.reference}
                    </p>
                    <p className="text-[13px] text-muted">
                      {monthOf(inv.periodStart)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {check.matches ? (
                      <Badge tone="ok" raw>
                        Matches
                      </Badge>
                    ) : (
                      <Badge tone="warn" raw>
                        Doesn&apos;t match
                      </Badge>
                    )}
                    <Badge tone={s.tone} raw>
                      {s.label}
                    </Badge>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
                  <div>
                    <dt className="text-[12px] text-faint">They billed</dt>
                    <dd className="text-ink">
                      {hours(inv.minutes)} · {money(inv.amountPence)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-faint">You confirmed</dt>
                    <dd className="text-ink">
                      {hours(check.confirmedMinutes)} over {visits.length} visit
                      {visits.length === 1 ? "" : "s"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-faint">
                      At the agreed rate
                    </dt>
                    <dd className="text-ink">
                      {check.expectedPence === null
                        ? "No rate set"
                        : money(check.expectedPence)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-faint">Difference</dt>
                    <dd className={check.matches ? "text-ok" : "text-warn"}>
                      {check.matches
                        ? "None"
                        : [
                            check.minutesDiff
                              ? signed(check.minutesDiff, hours)
                              : null,
                            check.penceDiff && Math.abs(check.penceDiff) > 50
                              ? signed(check.penceDiff, money)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                    </dd>
                  </div>
                </dl>
                {inv.status === "QUERIED" && inv.note ? (
                  <p className="mt-3 text-[13px] text-warn">
                    Queried: {inv.note}
                  </p>
                ) : null}
                <details className="mt-3">
                  <summary className="cursor-pointer list-none text-[13px] text-accent marker:hidden">
                    The visits you confirmed
                  </summary>
                  <ul className="mt-2 divide-y divide-line text-[13px]">
                    {visits.map((v) => (
                      <li
                        key={v.id}
                        className="flex justify-between gap-3 py-1.5"
                      >
                        <span>
                          {fmtRange(v.shift.startAt, v.shift.endAt)} ·{" "}
                          {v.shift.package.name} · {v.workerName}
                        </span>
                        <span className="whitespace-nowrap">
                          {hours(v.minutesWorked ?? 0)}
                        </span>
                      </li>
                    ))}
                    {visits.length === 0 ? (
                      <li className="py-1.5 text-muted">
                        None confirmed for this agency that month.
                      </li>
                    ) : null}
                  </ul>
                </details>
                {SUPPLIER_NEXT[inv.status as SupplierInvoiceStatus].length ? (
                  <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                    {SUPPLIER_NEXT[inv.status as SupplierInvoiceStatus].map(
                      (to) =>
                        to === "QUERIED" ? (
                          <details key={to} className="order-last w-full">
                            <summary
                              className={`${ghostButtonClass} inline-block cursor-pointer list-none marker:hidden`}
                            >
                              {verb[to]}
                            </summary>
                            <form
                              action={setSupplierStatus}
                              className="mt-2 flex flex-wrap items-end gap-2"
                            >
                              <input type="hidden" name="id" value={inv.id} />
                              <input type="hidden" name="status" value={to} />
                              <input
                                name="note"
                                maxLength={300}
                                placeholder="What's wrong, for the agency"
                                className={`${inputClass} w-72`}
                              />
                              <button className={ghostButtonClass}>
                                Send query
                              </button>
                            </form>
                          </details>
                        ) : (
                          <form key={to} action={setSupplierStatus}>
                            <input type="hidden" name="id" value={inv.id} />
                            <input type="hidden" name="status" value={to} />
                            <button className={buttonClass}>{verb[to]}</button>
                          </form>
                        ),
                    )}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </section>

        <aside>
          <Card className="p-5">
            <p className="mb-3 text-[15px] font-medium text-ink">
              Record an invoice
            </p>
            {agencies.length ? (
              <ActionForm action={recordInvoice} submit="Record and check">
                <Field label="From">
                  <select name="supplyAgencyId" className={inputClass}>
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.active ? "" : " (no longer on the list)"}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Their invoice no.">
                    <input
                      name="reference"
                      required
                      maxLength={60}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Month it covers">
                    <input
                      name="month"
                      type="month"
                      defaultValue={defaultMonth}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Hours billed">
                    <input
                      name="hours"
                      type="number"
                      step="0.25"
                      min="0"
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Total £">
                    <input
                      name="amount"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className={inputClass}
                    />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <p className="text-[14px] text-muted">
                Add your agencies under Supply → Request first.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </Page>
  );
}
