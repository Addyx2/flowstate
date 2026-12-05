import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, Field, inputClass, Page, PageHeader, Table, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago, fmtRange } from "@/lib/format";
import { SUPPLY_LABEL, type SupplyStatus } from "@/lib/supply";

import { book, cancel, hours, noShow } from "../actions";

export const metadata = { title: "Manage supply" };
export const dynamic = "force-dynamic";

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="font-serif text-[22px] text-ink">
        {title}
      </h2>
      {intro ? <p className="mb-3 mt-1 text-[14px] text-muted">{intro}</p> : <div className="mb-3" />}
      {children}
    </section>
  );
}

export default async function SupplyManagePage() {
  const user = await requireOffice();
  const now = new Date();
  const include = { supplyAgency: true, shift: { include: { package: true, jobRole: true } } } as const;
  const [offers, booked, waiting, recent] = await Promise.all([
    prisma.supplyRequest.findMany({ where: { agencyId: user.agencyId, status: "OFFERED", shift: { status: "OPEN", startAt: { gt: now } } }, include, orderBy: { shift: { startAt: "asc" } } }),
    prisma.supplyRequest.findMany({ where: { agencyId: user.agencyId, status: "BOOKED" }, include, orderBy: { shift: { startAt: "asc" } } }),
    prisma.supplyRequest.findMany({ where: { agencyId: user.agencyId, status: "SENT", shift: { status: "OPEN", startAt: { gt: now } } }, include, orderBy: { shift: { startAt: "asc" } } }),
    prisma.supplyRequest.findMany({
      where: { agencyId: user.agencyId, status: { in: ["DONE", "NO_SHOW"] }, shift: { startAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } } },
      include,
      orderBy: { shift: { startAt: "desc" } },
      take: 30,
    }),
  ]);
  const upcoming = booked.filter((r) => r.shift.endAt > now);
  const toConfirm = booked.filter((r) => r.shift.endAt <= now);
  const plannedHours = (r: (typeof booked)[number]) => ((r.shift.endAt.getTime() - r.shift.startAt.getTime()) / 3_600_000 - r.shift.breakMins / 60).toFixed(2);

  return (
    <Page>
      <PageHeader eyebrow="SUPPLY // MANAGE" title="Manage agency workers" intro="Offers from agencies, the workers you've booked, and their hours once the visit is over. Confirmed hours make the visit count as done, so it's on that month's invoice." />

      <Section id="offers" title="Offers to confirm" intro="Before you confirm, check with the agency that this worker's DBS and right to work are in date. Flowstate can't check another agency's staff.">
        {offers.length === 0 ? <Empty>No offers waiting.</Empty> : null}
        <div className="grid gap-3 lg:grid-cols-2">
          {offers.map((r) => (
            <Card key={r.id} className="p-5">
              <p className="text-[15px] text-ink">
                {fmtRange(r.shift.startAt, r.shift.endAt)} · {r.shift.package.name}
              </p>
              <p className="mb-3 text-[14px] text-muted">
                {r.supplyAgency.name} offers <span className="text-ink">{r.workerName}</span>
                {r.workerContact ? ` · ${r.workerContact}` : ""} · {r.respondedAt ? ago(r.respondedAt) : ""}
              </p>
              <ActionForm action={book} submit="Book this worker" quiet>
                <input type="hidden" name="id" value={r.id} />
                <label className="flex items-start gap-2 text-[13px] text-ink">
                  <input type="checkbox" name="checks" className="mt-0.5" /> {r.supplyAgency.name} has confirmed {r.workerName}&apos;s DBS and right to work are in date
                </label>
              </ActionForm>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="hours" title="Hours to confirm" intro="Visits by agency workers that have ended. Confirm the hours they worked, or record that nobody came.">
        {toConfirm.length === 0 ? <Empty>Nothing waiting.</Empty> : null}
        <div className="grid gap-3 lg:grid-cols-2">
          {toConfirm.map((r) => (
            <Card key={r.id} className="p-5">
              <p className="text-[15px] text-ink">
                {fmtRange(r.shift.startAt, r.shift.endAt)} · {r.shift.package.name}
              </p>
              <p className="mb-3 text-[14px] text-muted">
                {r.workerName} from {r.supplyAgency.name}
              </p>
              <div className="flex flex-wrap items-end gap-4">
                <ActionForm action={hours} submit="Confirm hours" quiet className="flex flex-wrap items-end gap-3 space-y-0">
                  <input type="hidden" name="id" value={r.id} />
                  <Field label="Hours worked">
                    <input name="hours" type="number" step="0.25" min="0" max="24" defaultValue={plannedHours(r)} className={`${inputClass} w-28`} />
                  </Field>
                </ActionForm>
                <form action={noShow}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="pb-2 text-[13px] text-muted hover:text-bad">Nobody came</button>
                </form>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="booked" title="Booked">
        <Table head={["Shift", "Worker", "Agency", ""]} empty="No agency workers booked.">
          {upcoming.map((r) => (
            <tr key={r.id}>
              <Td>
                {fmtRange(r.shift.startAt, r.shift.endAt)} · {r.shift.package.name}
              </Td>
              <Td>
                {r.workerName}
                {r.workerContact ? <span className="block text-[12px] text-muted">{r.workerContact}</span> : null}
              </Td>
              <Td>{r.supplyAgency.name}</Td>
              <Td className="text-right">
                <form action={cancel}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="text-[13px] text-muted hover:text-bad">Cancel booking</button>
                </form>
              </Td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section id="waiting" title="Waiting for an answer">
        <Table head={["Shift", "Asked", "Since"]} empty="No requests waiting.">
          {waiting.map((r) => (
            <tr key={r.id}>
              <Td>
                {fmtRange(r.shift.startAt, r.shift.endAt)} · {r.shift.package.name}
              </Td>
              <Td>{r.supplyAgency.name}</Td>
              <Td className="text-[13px] text-muted">{ago(r.createdAt)}</Td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section id="recent" title="Last 30 days">
        <Table head={["Shift", "Worker", "Agency", "Hours", ""]} empty="Nothing yet.">
          {recent.map((r) => (
            <tr key={r.id}>
              <Td>
                {fmtRange(r.shift.startAt, r.shift.endAt)} · {r.shift.package.name}
              </Td>
              <Td>{r.workerName}</Td>
              <Td>{r.supplyAgency.name}</Td>
              <Td>{r.minutesWorked !== null ? (r.minutesWorked / 60).toFixed(2) : "—"}</Td>
              <Td>
                <Badge tone={SUPPLY_LABEL[r.status as SupplyStatus].tone} raw>
                  {SUPPLY_LABEL[r.status as SupplyStatus].label}
                </Badge>
              </Td>
            </tr>
          ))}
        </Table>
      </Section>
    </Page>
  );
}
