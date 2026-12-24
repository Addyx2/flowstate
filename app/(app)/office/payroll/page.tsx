import Link from "next/link";

import {
  Badge,
  buttonClass,
  Card,
  cn,
  Field,
  ghostButtonClass,
  inputClass,
  Page,
  PageHeader,
  Table,
  Td,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, fmtRange, fullName } from "@/lib/format";
import { payPeriod } from "@/lib/payroll";

import { period, presets } from "./period";

export const metadata = { title: "Payroll" };
export const dynamic = "force-dynamic";

const hrs = (m: number) => (m / 60).toFixed(2);

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await requireAdmin();
  const p = period(await searchParams);
  const data = p.valid ? await payPeriod(user.agencyId, p.from, p.to) : null;
  const q = `from=${p.fromText}&to=${p.toText}`;
  const total = data?.rows.reduce((n, r) => n + r.plannedMinutes, 0) ?? 0;

  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // PAYROLL"
        title="Payroll"
        intro="Each of your carers' hours for a pay period, to hand to your payroll or accountant. Hours only: Flowstate doesn't hold pay rates or work out pay. Agency workers aren't here; their agency pays them."
      />

      <Card className="mb-6 p-5">
        <form className="flex flex-wrap items-end gap-3">
          <Field label="From">
            <input
              type="date"
              name="from"
              defaultValue={p.fromText}
              className={inputClass}
            />
          </Field>
          <Field label="To (inclusive)">
            <input
              type="date"
              name="to"
              defaultValue={p.toText}
              className={inputClass}
            />
          </Field>
          <button className={ghostButtonClass}>Show</button>
          <div className="flex flex-wrap gap-1.5 pb-1">
            {presets().map((x) => (
              <Link
                key={x.label}
                href={`?from=${x.from}&to=${x.to}`}
                className={cn(
                  "rounded-full px-3 py-1 text-[13px]",
                  x.from === p.fromText && x.to === p.toText
                    ? "bg-ink text-white"
                    : "bg-subtle text-muted hover:text-ink",
                )}
              >
                {x.label}
              </Link>
            ))}
          </div>
        </form>
        {!p.valid ? (
          <p className="mt-3 text-[14px] text-bad">
            Choose a period of up to three months, ending after it starts.
          </p>
        ) : null}
      </Card>

      {data ? (
        <>
          {data.unfinished.length ? (
            <Card className="mb-6 border-warn/40 bg-warn-soft p-5">
              <p className="text-[15px] font-medium text-warn">
                {data.unfinished.length} past visit
                {data.unfinished.length === 1 ? " isn't" : "s aren't"} finished,
                so {data.unfinished.length === 1 ? "it isn't" : "they aren't"}{" "}
                counted
              </p>
              <p className="mb-2 text-[13px] text-warn">
                Still booked but never checked out. Sort them in Shifts → Manage
                (or the carer checks out in the app), then come back.
              </p>
              <ul className="space-y-0.5 text-[13px] text-ink">
                {data.unfinished.slice(0, 8).map((s) => (
                  <li key={s.id}>
                    {fmtRange(s.startAt, s.endAt)} · {s.package.name} ·{" "}
                    {s.carer ? fullName(s.carer) : ""}
                  </li>
                ))}
                {data.unfinished.length > 8 ? (
                  <li className="text-muted">
                    and {data.unfinished.length - 8} more
                  </li>
                ) : null}
              </ul>
            </Card>
          ) : null}

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-muted">
              {fmtDate(p.from)} – {fmtDate(new Date(p.to.getTime() - 1))} ·{" "}
              {data.rows.length} carer{data.rows.length === 1 ? "" : "s"} ·{" "}
              {data.visits.length} visits · {hrs(total)} planned hours
            </p>
            <div className="flex gap-2">
              <a
                href={`/office/payroll/csv?${q}&kind=carers`}
                className={buttonClass}
              >
                Download hours (CSV)
              </a>
              <a
                href={`/office/payroll/csv?${q}&kind=visits`}
                className={ghostButtonClass}
              >
                Every visit (CSV)
              </a>
            </div>
          </div>

          <Table
            head={[
              "Carer",
              "Visits",
              "Planned hours",
              "Actual hours",
              "Weekday",
              "Weekend",
              "Bank holiday",
            ]}
            empty="No completed visits in this period."
          >
            {data.rows.map((r) => (
              <tr key={r.carerId}>
                <Td>{r.name}</Td>
                <Td>{r.visits}</Td>
                <Td className="font-medium">{hrs(r.plannedMinutes)}</Td>
                <Td>
                  {r.actualVisits ? hrs(r.actualMinutes) : "—"}
                  {r.actualVisits && r.actualVisits < r.visits ? (
                    <span className="block text-[12px] text-faint">
                      from {r.actualVisits} of {r.visits} visits
                    </span>
                  ) : null}
                </Td>
                <Td>{hrs(r.byDay.weekday)}</Td>
                <Td>{hrs(r.byDay.weekend)}</Td>
                <Td>
                  {r.byDay.bankHoliday ? (
                    <Badge tone="info" raw>
                      {hrs(r.byDay.bankHoliday)}
                    </Badge>
                  ) : (
                    "0.00"
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <p className="mt-3 text-[12px] text-faint">
            Planned hours are each visit&apos;s planned time less its break, as
            invoiced. Actual hours run from check-in to check-out, where the
            carer did both. Weekday, weekend and bank-holiday hours split the
            planned hours by the UK day each visit starts.
          </p>
        </>
      ) : null}
    </Page>
  );
}
