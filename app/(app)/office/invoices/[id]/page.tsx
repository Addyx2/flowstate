import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  buttonClass,
  Card,
  Field,
  ghostButtonClass,
  inputClass,
  linkClass,
  Page,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDate, fmtTime } from "@/lib/format";
import { hours, money, NEXT, STATUS, type InvoiceStatus } from "@/lib/invoices";

import { deleteDraft, setBillTo, setStatus } from "../actions";
import { PrintButton } from "../PrintButton";

export const dynamic = "force-dynamic";

const day = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/London",
  });

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAdmin();
  const inv = await prisma.invoice.findFirst({
    where: { id: (await params).id, agencyId: user.agencyId },
    include: {
      package: true,
      payer: true,
      contract: true,
      lines: {
        orderBy: { startAt: "asc" },
        include: { shift: { select: { checkInAt: true, checkOutAt: true } } },
      },
    },
  });
  if (!inv) notFound();
  const s = STATUS[inv.status as keyof typeof STATUS];
  const next = NEXT[inv.status as InvoiceStatus];
  const label = {
    ISSUED: "Issue it",
    PAID: "Mark paid",
    VOID: "Void it",
    DRAFT: "",
  } as const;

  return (
    <Page>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/office/invoices" className={linkClass}>
          ← Invoices
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <a
            href={`/office/invoices/${inv.id}/csv`}
            className={ghostButtonClass}
          >
            Download CSV
          </a>
          {next.map((to) => (
            <form key={to} action={setStatus}>
              <input type="hidden" name="id" value={inv.id} />
              <input type="hidden" name="status" value={to} />
              <button
                className={to === "VOID" ? ghostButtonClass : buttonClass}
              >
                {label[to]}
              </button>
            </form>
          ))}
          {inv.status === "DRAFT" ? (
            <form action={deleteDraft}>
              <input type="hidden" name="id" value={inv.id} />
              <button className="px-2 text-[13px] text-muted hover:text-bad">
                Delete draft
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <Card className="p-8 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="font-serif text-[30px] leading-tight text-ink">
              {user.agency.name}
            </p>
            <p className="text-[14px] text-muted">Invoice</p>
          </div>
          <div className="text-right text-[14px]">
            <p className="font-medium text-ink">{inv.number}</p>
            <p className="text-muted">
              <span className="print:hidden">
                <Badge tone={s.tone} raw>
                  {s.label}
                </Badge>{" "}
              </span>
              {inv.issuedAt
                ? `Issued ${fmtDate(inv.issuedAt)}`
                : "Not issued yet"}
            </p>
            {inv.dueAt ? (
              <p className="text-muted">Due {fmtDate(inv.dueAt)}</p>
            ) : null}
            {inv.paidAt ? (
              <p className="text-ok">Paid {fmtDate(inv.paidAt)}</p>
            ) : null}
          </div>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-[12px] text-faint">To</p>
            <p className="text-[15px] text-ink">{inv.billTo}</p>
            {inv.payer?.address ? (
              <p className="whitespace-pre-line text-[13px] text-muted">
                {inv.payer.address}
              </p>
            ) : null}
            {inv.reference ? (
              <p className="text-[13px] text-muted">
                Reference: {inv.reference}
              </p>
            ) : null}
            {inv.status === "DRAFT" ? (
              <details className="mt-1 print:hidden">
                <summary className="cursor-pointer list-none text-[12px] text-accent marker:hidden">
                  Change
                </summary>
                <ActionForm action={setBillTo} submit="Save" className="mt-2">
                  <input type="hidden" name="id" value={inv.id} />
                  <Field label="Invoice to">
                    <input
                      name="billTo"
                      defaultValue={inv.billTo}
                      maxLength={200}
                      className={inputClass}
                    />
                  </Field>
                </ActionForm>
              </details>
            ) : null}
          </div>
          <div>
            <p className="text-[12px] text-faint">For care visits to</p>
            <p className="text-[15px] text-ink">
              {inv.package.name}
              {inv.contract ? (
                <span className="text-muted"> · {inv.contract.service}</span>
              ) : null}
            </p>
            <p className="text-[13px] text-muted">
              {fmtDate(inv.periodStart)} –{" "}
              {fmtDate(new Date(inv.periodEnd.getTime() - 1))}
            </p>
          </div>
        </div>

        <table className="mt-8 w-full text-left text-[14px]">
          <thead>
            <tr className="border-b border-line text-[12px] text-faint">
              <th className="py-2 font-normal">Date</th>
              <th className="py-2 font-normal">Visit</th>
              <th className="py-2 font-normal print:hidden">
                Checked in / out
              </th>
              <th className="py-2 text-right font-normal">Hours</th>
              <th className="py-2 text-right font-normal">Rate</th>
              <th className="py-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id} className="border-b border-divider">
                <td className="whitespace-nowrap py-2">{day(l.startAt)}</td>
                <td className="whitespace-nowrap py-2">
                  {fmtTime(l.startAt)}–{fmtTime(l.endAt)}
                </td>
                <td className="whitespace-nowrap py-2 text-[13px] text-muted print:hidden">
                  {l.shift.checkInAt && l.shift.checkOutAt
                    ? `${fmtTime(l.shift.checkInAt)}–${fmtTime(l.shift.checkOutAt)}`
                    : "—"}
                </td>
                <td className="py-2 text-right">
                  {(l.minutes / 60).toFixed(2)}
                </td>
                <td className="py-2 text-right">
                  {money(l.ratePence)}
                  {l.tier && l.tier !== "Weekday" ? (
                    <span className="block text-[11px] text-faint">
                      {l.tier}
                    </span>
                  ) : null}
                  {l.feePence ? (
                    <span className="block text-[11px] text-faint">
                      + {money(l.feePence)} visit fee
                    </span>
                  ) : null}
                </td>
                <td className="py-2 text-right">{money(l.amountPence)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="pt-4 text-[13px] text-muted">
                {inv.lines.length} visit{inv.lines.length === 1 ? "" : "s"},
                billed at their planned times less breaks
                {inv.contract
                  ? ", with the rate card's minimum and rounding"
                  : ""}
                .
              </td>
              <td className="print:hidden" />
              <td className="pt-4 text-right font-medium">
                {hours(inv.minutes)}
              </td>
              <td />
              <td className="pt-4 text-right font-serif text-[22px] text-ink">
                {money(inv.totalPence)}
              </td>
            </tr>
          </tfoot>
        </table>
      </Card>
    </Page>
  );
}
