import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { Card, cn, Empty, Field, inputClass, Label, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtRange } from "@/lib/format";
import { postcodeArea } from "@/lib/links";
import { SUPPLY_LABEL, type SupplyStatus } from "@/lib/supply";

import { addAgency, moveAgency, removeAgency, setRate } from "../actions";
import { AskForm } from "./AskForm";

export const metadata = { title: "Request" };
export const dynamic = "force-dynamic";

const workspaceUrl = (process.env.AULTRUM_WORKSPACE_URL ?? "https://workspace.aultrum.co.uk").replace(/\/+$/, "");

export default async function SupplyRequestPage({ searchParams }: { searchParams: Promise<{ shift?: string }> }) {
  const user = await requireOffice();
  const selected = (await searchParams).shift;
  const now = new Date();
  const [agencies, open] = await Promise.all([
    prisma.supplyAgency.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: [{ rank: "asc" }, { createdAt: "asc" }] }),
    prisma.shift.findMany({
      where: { agencyId: user.agencyId, status: "OPEN", startAt: { gt: now, lt: new Date(now.getTime() + 14 * 86_400_000) } },
      include: { package: true, jobRole: true, supplyRequests: { include: { supplyAgency: true } } },
      orderBy: { startAt: "asc" },
      take: 40,
    }),
  ]);
  const shift = open.find((s) => s.id === selected) ?? null;

  return (
    <Page>
      <PageHeader
        eyebrow="SUPPLY // REQUEST"
        title="Request agency workers"
        intro="When your own carers can't cover a shift, ask the agencies on your Preferred Supply List. Each gets a link showing only the time, area and role, and answers with a worker or a no."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="open" className="min-w-0">
          <h2 id="open" className="mb-3 font-serif text-[22px] text-ink">
            Open shifts, next two weeks
          </h2>
          {open.length === 0 ? <Empty>No open shifts in the next two weeks.</Empty> : null}
          <div className="space-y-2">
            {open.map((s) => {
              const live = s.supplyRequests.filter((r) => r.status === "SENT" || r.status === "OFFERED");
              const offers = s.supplyRequests.filter((r) => r.status === "OFFERED").length;
              const on = shift?.id === s.id;
              return (
                <Card key={s.id} className={cn("p-4", on && "border-ink")}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[15px] text-ink">
                        {fmtRange(s.startAt, s.endAt)} · {s.package.name}
                      </p>
                      <p className="text-[13px] text-muted">
                        {s.jobRole?.name ?? "Any role"} · {postcodeArea(s.package.postcode)}
                        {live.length ? ` · ${live.length} asked${offers ? `, ${offers} offered a worker` : ""}` : ""}
                      </p>
                    </div>
                    {offers ? (
                      <Link href="/supply/manage" className="text-[13px] text-accent hover:underline">
                        Confirm an offer →
                      </Link>
                    ) : (
                      <Link href={on ? "/supply/request" : `/supply/request?shift=${s.id}`} scroll={false} className="text-[13px] text-accent hover:underline">
                        {on ? "Close" : live.length ? "Ask more" : "Ask agencies"}
                      </Link>
                    )}
                  </div>
                  {on ? (
                    <div className="mt-4 border-t border-line pt-4">
                      {agencies.length ? (
                        <AskForm
                          shiftId={s.id}
                          agencies={agencies.map((a) => {
                            const r = s.supplyRequests.find((x) => x.supplyAgencyId === a.id && x.status !== "CANCELLED");
                            return { id: a.id, name: a.name, email: a.email, asked: r ? SUPPLY_LABEL[r.status as SupplyStatus].label.toLowerCase() : null };
                          })}
                        />
                      ) : (
                        <p className="text-[14px] text-muted">Add agencies to your Preferred Supply List first.</p>
                      )}
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </section>

        <aside className="space-y-4">
          <Card className="p-5">
            <Label>Agencies on Pleasant</Label>
            <p className="mb-3 text-[13px] text-muted">
              Agencies that run on Pleasant take requests through Aultrum Workspace Supply, where your team signs in with the same Aultrum ID: request staff, see who&apos;s coming and sign their timesheets. Each agency connects you there with an Aultrum Link.
            </p>
            <a href={`${workspaceUrl}/supply`} target="_blank" rel="noreferrer" className="text-[14px] text-accent hover:underline">
              Open Workspace Supply →
            </a>
          </Card>
          <Card className="p-5">
            <Label>Preferred Supply List</Label>
            <p className="mb-3 text-[13px] text-muted">The agencies you use, in the order you&apos;d ask them.</p>
            {agencies.length ? (
              <ol className="mb-4 divide-y divide-line">
                {agencies.map((a, i) => (
                  <li key={a.id} className="flex items-start justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="text-[14px] text-ink">
                        <span className="mr-2 text-[12px] text-faint">{i + 1}</span>
                        {a.name}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {[a.contactName, a.email, a.phone, a.ratePence ? `£${(a.ratePence / 100).toFixed(2)}/h` : null].filter(Boolean).join(" · ") || "No contact details"}
                      </p>
                      <details className="mt-0.5">
                        <summary className="cursor-pointer list-none text-[12px] text-accent marker:hidden">Agreed rate</summary>
                        <ActionForm action={setRate} submit="Save" quiet className="mt-1 flex items-end gap-2 space-y-0">
                          <input type="hidden" name="id" value={a.id} />
                          <input name="rate" type="number" step="0.01" min="0" defaultValue={a.ratePence ? (a.ratePence / 100).toFixed(2) : ""} aria-label="£ per hour" className={`${inputClass} w-24`} />
                        </ActionForm>
                      </details>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[12px]">
                      {i > 0 ? (
                        <form action={moveAgency}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="dir" value="up" />
                          <button aria-label={`Move ${a.name} up`} className="text-muted hover:text-ink">
                            ↑
                          </button>
                        </form>
                      ) : null}
                      {i < agencies.length - 1 ? (
                        <form action={moveAgency}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="dir" value="down" />
                          <button aria-label={`Move ${a.name} down`} className="text-muted hover:text-ink">
                            ↓
                          </button>
                        </form>
                      ) : null}
                      <form action={removeAgency}>
                        <input type="hidden" name="id" value={a.id} />
                        <button className="text-muted hover:text-bad">Remove</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mb-4 text-[14px] text-muted">None yet.</p>
            )}
            <ActionForm action={addAgency} submit="Add agency">
              <Field label="Agency">
                <input name="name" required maxLength={80} className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Contact">
                  <input name="contactName" maxLength={80} className={inputClass} />
                </Field>
                <Field label="Phone">
                  <input name="phone" maxLength={30} className={inputClass} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Email (requests go here)">
                  <input name="email" type="email" maxLength={120} className={inputClass} />
                </Field>
                <Field label="Agreed £/hour">
                  <input name="rate" type="number" step="0.01" min="0" placeholder="28.50" className={inputClass} />
                </Field>
              </div>
            </ActionForm>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
