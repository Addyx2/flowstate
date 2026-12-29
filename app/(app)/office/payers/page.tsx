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
  Tabs,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  CYCLES,
  fundingFor,
  PAYER_KINDS,
  PAYMENT_METHODS,
  SEND_BY,
  type Cycle,
} from "@/lib/funding";
import { hours, money } from "@/lib/invoices";

import { addContractAction, endContractAction } from "./actions";
import { PayerForm } from "./PayerForm";
import { PAYER_TABS } from "./tabs";

export const metadata = { title: "Payers and contracts" };
export const dynamic = "force-dynamic";

const day = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** Payers and contracts (D75): who pays for each Package, and on what terms. */
export default async function PayersPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string }>;
}) {
  const user = await requireAdmin();
  const { id, new: adding } = await searchParams;
  const now = new Date();
  const payers = await prisma.payer.findMany({
    where: { agencyId: user.agencyId },
    include: {
      contracts: {
        where: { OR: [{ endsOn: null }, { endsOn: { gte: now } }] },
        select: { id: true },
      },
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  const current = adding
    ? null
    : (payers.find((p) => p.id === id) ?? payers[0] ?? null);
  const [payer, packages, cards, outstanding] = current
    ? await Promise.all([
        prisma.payer.findUnique({
          where: { id: current.id },
          include: {
            contracts: {
              include: { package: true, rateCard: true },
              orderBy: [
                { endsOn: { sort: "asc", nulls: "first" } },
                { createdAt: "asc" },
              ],
            },
          },
        }),
        prisma.package.findMany({
          where: { agencyId: user.agencyId, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        }),
        prisma.rateCard.findMany({
          where: { agencyId: user.agencyId, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        }),
        prisma.invoice.aggregate({
          where: {
            agencyId: user.agencyId,
            payerId: current.id,
            status: "ISSUED",
          },
          _sum: { totalPence: true },
          _count: true,
        }),
      ])
    : [null, [], [], null];
  const running =
    payer?.contracts.filter((c) => !c.endsOn || c.endsOn >= now) ?? [];
  const funding = new Map(
    (
      await Promise.all(
        [...new Set(running.map((c) => c.packageId))].map(
          async (pid) =>
            [pid, await fundingFor(user.agencyId, pid, now)] as const,
        ),
      )
    ).flatMap(([, f]) => f.lines.map((l) => [l.contractId, l] as const)),
  );

  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // PAYERS"
        title="Payers and contracts"
        intro="Who pays for each Package: councils, the NHS, the person or their family. Each contract sets the service, the rate card, the hours commissioned each week and how often to invoice."
      />
      <Tabs tabs={PAYER_TABS} active="/office/payers" />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="space-y-2">
          <Link
            href="/office/payers?new=1"
            className="mb-2 flex items-center justify-center rounded-lg border border-dashed border-line bg-card px-3 py-2 text-body text-muted hover:border-faint hover:text-ink"
          >
            + New payer
          </Link>
          {payers.length === 0 ? (
            <p className="px-1 text-body text-muted">
              No payers yet. Add the councils and people who pay for care.
            </p>
          ) : null}
          {payers.map((p) => (
            <Link
              key={p.id}
              href={`/office/payers?id=${p.id}`}
              className={cn(
                "block rounded-xl border px-4 py-3 transition",
                current?.id === p.id
                  ? "border-accent bg-accent-soft/40"
                  : "border-line bg-card hover:border-faint",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-body font-medium text-ink">{p.name}</p>
                {!p.active ? <Badge raw>Inactive</Badge> : null}
              </div>
              <p className="mt-1 text-caption text-muted">
                {PAYER_KINDS[p.kind as keyof typeof PAYER_KINDS]?.split(
                  " (",
                )[0] ?? p.kind}{" "}
                · {p.contracts.length} contract
                {p.contracts.length === 1 ? "" : "s"}
              </p>
              <p className="text-caption text-faint">
                {
                  PAYMENT_METHODS[
                    p.paymentMethod as keyof typeof PAYMENT_METHODS
                  ]
                }{" "}
                · by {SEND_BY[p.sendBy as keyof typeof SEND_BY].toLowerCase()}
              </p>
            </Link>
          ))}
        </aside>

        <section className="min-w-0 space-y-6">
          {!payer ? (
            <Card>
              <p className="mb-4 text-callout font-medium text-ink">New payer</p>
              <PayerForm />
            </Card>
          ) : (
            <>
              <Card>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-caption text-faint">Payer profile</p>
                    <h2 className="font-serif text-title2 text-ink">
                      {payer.name}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-title3 leading-none text-ink">
                      {money(outstanding?._sum.totalPence ?? 0)}
                    </p>
                    <p className="text-caption text-muted">
                      outstanding on {outstanding?._count ?? 0} issued invoice
                      {outstanding?._count === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <dl className="grid gap-x-6 gap-y-3 text-body sm:grid-cols-3">
                  {[
                    [
                      "Who",
                      PAYER_KINDS[payer.kind as keyof typeof PAYER_KINDS] ??
                        payer.kind,
                    ],
                    [
                      "Invoices go by",
                      payer.sendBy === "POST"
                        ? "Post"
                        : `Email${payer.email ? ` to ${payer.email}` : ""}`,
                    ],
                    [
                      "Pays by",
                      `${PAYMENT_METHODS[payer.paymentMethod as keyof typeof PAYMENT_METHODS]}, within ${payer.paymentDays} days`,
                    ],
                    [
                      "Contact",
                      [payer.contactName, payer.phone]
                        .filter(Boolean)
                        .join(" · ") || "—",
                    ],
                    ["Address", payer.address || "—"],
                    ["Your reference", payer.reference || "—"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-faint">{k}</dt>
                      <dd className="whitespace-pre-line text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
                <details className="mt-6 border-t border-line pt-4">
                  <summary className="tap cursor-pointer text-body text-accent">
                    Edit payer
                  </summary>
                  <div className="mt-4">
                    <PayerForm payer={payer} />
                  </div>
                </details>
              </Card>

              <Card>
                <p className="mb-1 text-callout font-medium text-ink">
                  Contracts
                </p>
                <p className="mb-4 text-body text-muted">
                  Hours this week are visits done, then everything booked. When
                  more is booked than commissioned and no other payer covers it,
                  the visits show as unfunded on the Package and when you
                  invoice.
                </p>
                {payer.contracts.length ? (
                  <ul className="divide-y divide-line">
                    {payer.contracts.map((c) => {
                      const f = funding.get(c.id);
                      const ended = c.endsOn && c.endsOn < now;
                      return (
                        <li key={c.id} className="py-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-body font-medium text-ink">
                                <Link
                                  href={`/packages/${c.packageId}`}
                                  className={linkClass}
                                >
                                  {c.package.name}
                                </Link>{" "}
                                · {c.service}
                              </p>
                              <p className="text-caption text-muted">
                                {c.rateCard.name} · invoiced{" "}
                                {CYCLES[c.cycle as Cycle]?.toLowerCase() ??
                                  c.cycle}
                                {c.reference ? ` · ref ${c.reference}` : ""} ·
                                from {day(c.startsOn)}
                                {c.endsOn ? ` to ${day(c.endsOn)}` : ""}
                                {c.priority > 1
                                  ? ` · pays after priority ${c.priority - 1}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              {ended ? (
                                <Badge raw>Ended</Badge>
                              ) : f ? (
                                <span
                                  className={cn(
                                    "text-body",
                                    f.state === "over"
                                      ? "text-bad"
                                      : f.state === "under"
                                        ? "text-warn"
                                        : "text-ink",
                                  )}
                                >
                                  {hours(f.deliveredMinutes)} done ·{" "}
                                  {hours(f.plannedMinutes)} booked
                                  {f.commissionedMinutes !== null
                                    ? ` of ${hours(f.commissionedMinutes)}`
                                    : " (no cap)"}
                                </span>
                              ) : (
                                <Badge raw>Starts {day(c.startsOn)}</Badge>
                              )}
                              {!ended && !c.endsOn ? (
                                <form action={endContractAction}>
                                  <input type="hidden" name="id" value={c.id} />
                                  <button className="tap text-body text-muted hover:text-bad">
                                    End today
                                  </button>
                                </form>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-body text-muted">No contracts yet.</p>
                )}
                <details
                  className="mt-4 border-t border-line pt-4"
                  open={!payer.contracts.length}
                >
                  <summary className="tap cursor-pointer text-body text-accent">
                    Add a contract
                  </summary>
                  {cards.length === 0 ? (
                    <p className="mt-3 text-body text-muted">
                      Add a{" "}
                      <Link
                        href="/office/payers/rate-cards"
                        className={linkClass}
                      >
                        rate card
                      </Link>{" "}
                      first.
                    </p>
                  ) : (
                    <div className="mt-4">
                      <ActionForm
                        action={addContractAction}
                        submit="Add contract" quiet
                      >
                        <input type="hidden" name="payerId" value={payer.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Package">
                            <select
                              name="packageId"
                              required
                              className={inputClass}
                            >
                              {packages.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Service">
                            <input
                              name="service"
                              required
                              maxLength={80}
                              placeholder="e.g. Personal care"
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Rate card">
                            <select
                              name="rateCardId"
                              required
                              className={inputClass}
                            >
                              {cards.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Invoice">
                            <select
                              name="cycle"
                              defaultValue="FOUR_WEEKLY"
                              className={inputClass}
                            >
                              {Object.entries(CYCLES).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Hours a week commissioned (blank = no cap)">
                            <input
                              name="weeklyHours"
                              type="number"
                              step="0.25"
                              min="0.25"
                              max="168"
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Their purchase order or reference">
                            <input
                              name="reference"
                              maxLength={80}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Order, if more than one payer funds the Package">
                            <select
                              name="priority"
                              defaultValue="1"
                              className={inputClass}
                            >
                              <option value="1">Pays first</option>
                              <option value="2">
                                Pays second (e.g. a top-up)
                              </option>
                              <option value="3">Pays third</option>
                            </select>
                          </Field>
                          <Field label="Starts">
                            <input
                              name="startsOn"
                              type="date"
                              required
                              defaultValue={now.toISOString().slice(0, 10)}
                              className={inputClass}
                            />
                          </Field>
                        </div>
                      </ActionForm>
                    </div>
                  )}
                </details>
              </Card>
            </>
          )}
        </section>
      </div>
    </Page>
  );
}
