import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, cn, Field, inputClass, Page, PageHeader, Table, Tabs, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { complianceRows, DUE_SOON_DAYS, STATE_LABEL, STATE_TONE, type ComplianceRow } from "@/lib/checks";
import { prisma } from "@/lib/db";
import { fmtDate, fmtRange } from "@/lib/format";

import { addCheck } from "../../actions";
import { ONBOARDING_TABS } from "../tabs";

export const metadata = { title: "Checks and expiry" };
export const dynamic = "force-dynamic";

const PATH = "/workforce/onboarding/checks";

function when(r: ComplianceRow) {
  if (r.daysLeft === null) return r.state === "MISSING" ? "Not on file" : "No expiry";
  if (r.daysLeft < 0) return `${fmtDate(r.expiresAt!)} · ${-r.daysLeft} day${r.daysLeft === -1 ? "" : "s"} ago`;
  if (r.daysLeft === 0) return `${fmtDate(r.expiresAt!)} · today`;
  return `${fmtDate(r.expiresAt!)} · in ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"}`;
}

export default async function ChecksPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireOffice();
  const showAll = (await searchParams).show === "all";
  const now = new Date();

  const [carers, roles, upcoming] = await Promise.all([
    prisma.carer.findMany({ where: { agencyId: user.agencyId, status: { not: "INACTIVE" } }, include: { checks: true } }),
    prisma.jobRole.findMany({ where: { agencyId: user.agencyId } }),
    prisma.shift.findMany({
      where: { agencyId: user.agencyId, status: "BOOKED", carerId: { not: null }, startAt: { gte: now } },
      orderBy: { startAt: "asc" },
      distinct: ["carerId"],
      select: { carerId: true, startAt: true, endAt: true },
    }),
  ]);
  const next = new Map(upcoming.map((s) => [s.carerId!, s.startAt]));
  const nextEnd = new Map(upcoming.map((s) => [s.carerId!, s.endAt]));
  const all = complianceRows(carers, roles, next, now);
  const attention = all.filter((r) => r.state !== "OK");
  const rows = showAll ? all : attention;

  const count = (f: (r: ComplianceRow) => boolean) => all.filter(f).length;
  const tiles = [
    { label: "Blocking bookings", value: count((r) => r.blocksBooking), tone: "text-bad" },
    { label: "Expired", value: count((r) => r.state === "EXPIRED"), tone: "text-bad" },
    { label: "Not on file", value: count((r) => r.state === "MISSING"), tone: "text-ink" },
    { label: `Due in ${DUE_SOON_DAYS} days`, value: count((r) => r.state === "DUE_SOON"), tone: "text-warn" },
    { label: "In date", value: count((r) => r.state === "OK"), tone: "text-ok" },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow="WORKFORCE // ONBOARDING"
        title="Checks and expiry"
        intro={`DBS, right to work and the training each carer's role needs, across ${carers.length} carer${carers.length === 1 ? "" : "s"}. A missing or expired DBS or right to work stops them being booked. Anything expiring within ${DUE_SOON_DAYS} days is flagged.`}
      />
      <Tabs tabs={ONBOARDING_TABS} active={PATH} />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="p-4">
            <p className="text-[13px] text-muted">{t.label}</p>
            <p className={cn("mt-1 font-serif text-[30px] leading-none", t.value ? t.tone : "text-faint")}>{t.value}</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5" role="navigation" aria-label="Show">
        {[
          { href: PATH, label: `Needs attention (${attention.length})`, on: !showAll },
          { href: `${PATH}?show=all`, label: `Everything (${all.length})`, on: showAll },
        ].map((c) => (
          <Link key={c.href} href={c.href} aria-current={c.on ? "page" : undefined} className={cn("rounded-full px-3 py-1 text-[13px] transition", c.on ? "bg-ink text-white" : "bg-subtle text-muted hover:text-ink")}>
            {c.label}
          </Link>
        ))}
      </div>

      <Table head={["Carer", "Check", "Expires", "Status", "Next shift", ""]} empty={showAll ? "No carers yet." : "Everything is in date."}>
        {rows.map((r) => (
          <tr key={`${r.carerId}:${r.kind}:${r.name}`}>
            <Td>
              <span className="whitespace-nowrap text-ink">{r.carer}</span>
              {r.carerStatus === "ONBOARDING" ? <span className="block text-[12px] text-muted">Onboarding</span> : null}
            </Td>
            <Td>{r.item}</Td>
            <Td className="whitespace-nowrap text-[13px] text-muted">{when(r)}</Td>
            <Td>
              <Badge tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</Badge>
              {r.blocksBooking ? <span className="mt-1 block whitespace-nowrap text-[12px] text-bad">Can&apos;t be booked</span> : null}
            </Td>
            <Td className="whitespace-nowrap text-[13px]">
              {r.nextShift ? (
                <Link href={`/shifts/manage?carer=${r.carerId}`} className={cn("hover:underline", r.blocksBooking ? "text-bad" : "text-accent")}>
                  {fmtRange(r.nextShift, nextEnd.get(r.carerId)!)}
                </Link>
              ) : (
                <span className="text-faint">None booked</span>
              )}
            </Td>
            <Td className="min-w-[13rem]">
              {r.state !== "OK" || showAll ? (
                <details className="group">
                  <summary className="cursor-pointer list-none text-[13px] text-accent marker:hidden hover:underline">{r.state === "MISSING" ? "Record it" : "Record renewal"}</summary>
                  <ActionForm action={addCheck} submit="Save" className="mt-2">
                    <input type="hidden" name="carerId" value={r.carerId} />
                    <input type="hidden" name="kind" value={r.kind} />
                    <input type="hidden" name="name" value={r.name} />
                    <Field label="Expires (leave empty if it doesn't)">
                      <input name="expiresAt" type="date" className={inputClass} />
                    </Field>
                    <Field label="Reference (optional)">
                      <input name="reference" maxLength={60} className={inputClass} />
                    </Field>
                  </ActionForm>
                </details>
              ) : null}
            </Td>
          </tr>
        ))}
      </Table>
    </Page>
  );
}
