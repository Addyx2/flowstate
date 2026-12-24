import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  Card,
  cn,
  Field,
  inputClass,
  linkClass,
  Page,
  PageHeader,
  Table,
  Tabs,
  Td,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { CYCLES } from "@/lib/funding";
import { hours, money, STATUS } from "@/lib/invoices";

import { generate } from "./actions";
import { INVOICE_TABS } from "./tabs";

export const metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

const monthOf = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
const short = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/London",
  });
/** A calendar month by name; a weekly or four-weekly period by its dates. */
const periodOf = (a: Date, b: Date) =>
  a.toLocaleDateString("en-GB", {
    day: "numeric",
    timeZone: "Europe/London",
  }) === "1" &&
  (b.getTime() - a.getTime()) / 86_400_000 > 27.5 &&
  (b.getTime() - a.getTime()) / 86_400_000 < 31.5
    ? monthOf(a)
    : `${short(a)} – ${short(new Date(b.getTime() - 1))}`;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const user = await requireAdmin();
  const show = (await searchParams).show;
  const now = new Date();
  const where = {
    agencyId: user.agencyId,
    ...(show === "open"
      ? { status: { in: ["DRAFT", "ISSUED"] } }
      : show === "all"
        ? {}
        : { status: { not: "VOID" } }),
  };
  const invoices = await prisma.invoice.findMany({
    where,
    include: { package: true },
    orderBy: [{ periodStart: "desc" }, { number: "desc" }],
    take: 200,
  });
  const outstanding = await prisma.invoice.aggregate({
    where: { agencyId: user.agencyId, status: "ISSUED" },
    _sum: { totalPence: true },
    _count: true,
  });
  const overdue = await prisma.invoice.count({
    where: { agencyId: user.agencyId, status: "ISSUED", dueAt: { lt: now } },
  });
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 15);
  const defaultMonth = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;

  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // INVOICE"
        title="Invoices"
        intro="Invoices to councils and clients, made from completed visits: per contract on its rate card, or at a Package's own rate if it has no payer yet. They show times, hours and money only."
      />
      <Tabs tabs={INVOICE_TABS} active="/office/invoices" />

      <div className="mb-6 grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-[13px] text-muted">Outstanding</p>
            <p className="mt-1 font-serif text-[28px] leading-none text-ink">
              {money(outstanding._sum.totalPence ?? 0)}
            </p>
            <p className="mt-1 text-[12px] text-faint">
              {outstanding._count} issued, not yet paid
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[13px] text-muted">Overdue</p>
            <p
              className={cn(
                "mt-1 font-serif text-[28px] leading-none",
                overdue ? "text-bad" : "text-faint",
              )}
            >
              {overdue}
            </p>
            <p className="mt-1 text-[12px] text-faint">past their due date</p>
          </Card>
        </div>
        <Card className="p-5">
          <p className="mb-2 text-[15px] font-medium text-ink">
            Draft invoices
          </p>
          <ActionForm action={generate} submit="Draft invoices">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cycle">
                <select
                  name="cycle"
                  defaultValue="MONTHLY"
                  className={inputClass}
                >
                  {Object.entries(CYCLES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Any day in the period">
                <input
                  type="date"
                  name="from"
                  defaultValue={`${defaultMonth}-01`}
                  className={inputClass}
                />
              </Field>
            </div>
            <p className="text-[12px] text-faint">
              One per contract on that cycle, priced on its rate card, from
              completed visits not already invoiced. Weeks start on Monday.
              Packages without a payer are billed monthly at their own rate.
              Drafts can be checked and deleted before you issue them.
            </p>
          </ActionForm>
        </Card>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {[
          { key: undefined, label: "Current" },
          { key: "open", label: "Draft and issued" },
          { key: "all", label: "Everything, including void" },
        ].map((c) => (
          <Link
            key={c.label}
            href={c.key ? `?show=${c.key}` : "?"}
            className={cn(
              "rounded-full px-3 py-1 text-[13px]",
              show === c.key
                ? "bg-ink text-white"
                : "bg-subtle text-muted hover:text-ink",
            )}
          >
            {c.label}
          </Link>
        ))}
      </div>

      <Table
        head={[
          "Invoice",
          "To",
          "Package",
          "Period",
          "Hours",
          "Total",
          "Status",
        ]}
        empty="No invoices yet. Draft some for last month above."
      >
        {invoices.map((i) => {
          const s = STATUS[i.status as keyof typeof STATUS];
          const late = i.status === "ISSUED" && i.dueAt && i.dueAt < now;
          return (
            <tr key={i.id}>
              <Td>
                <Link href={`/office/invoices/${i.id}`} className={linkClass}>
                  {i.number}
                </Link>
              </Td>
              <Td>{i.billTo}</Td>
              <Td>{i.package.name}</Td>
              <Td className="whitespace-nowrap">
                {periodOf(i.periodStart, i.periodEnd)}
              </Td>
              <Td>{hours(i.minutes)}</Td>
              <Td className="whitespace-nowrap">{money(i.totalPence)}</Td>
              <Td>
                <Badge tone={late ? "bad" : s.tone} raw>
                  {late ? "Overdue" : s.label}
                </Badge>
                {i.status === "ISSUED" && i.dueAt ? (
                  <span className="block text-[12px] text-faint">
                    due {fmtDate(i.dueAt)}
                  </span>
                ) : null}
              </Td>
            </tr>
          );
        })}
      </Table>
    </Page>
  );
}
