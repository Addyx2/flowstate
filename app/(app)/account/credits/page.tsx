import { Badge, buttonClass, Card, ghostButtonClass, Label, linkClass, Page, PageHeader, Table, Td } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { activeCarers, carerCover, monthOf, pounds } from "@/lib/billing";
import { allowanceView, usageThisMonth, usageToday } from "@/lib/credits";

import { CheckoutButton } from "./CheckoutButton";

export const metadata = { title: "Plan and credits" };
export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = { sms_out: "Pushbot texts sent", sms_in: "Pushbot texts received", assist_turn: "Assist answers", number_month: "Pushbot numbers, by the month" };
const OUTCOME: Record<string, { label: string; tone: "ok" | "info" | "warn" | "bad" | "muted" }> = {
  CHARGED: { label: "Charged", tone: "ok" },
  NOT_ENFORCED: { label: "Not charged yet", tone: "info" },
  UNREACHABLE: { label: "Not charged (Aultrum ID unreachable)", tone: "muted" },
  REFUSED: { label: "Refused: no credits", tone: "bad" },
  UNPAID: { label: "Used after credits ran out", tone: "warn" },
  LIMITED: { label: "Stopped by today's limit", tone: "warn" },
};

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className="text-ink">{label}</span>
        <span className="tabular-nums text-muted">
          {used.toLocaleString("en-GB")} of {limit.toLocaleString("en-GB")}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className={pct >= 100 ? "h-full bg-bad" : pct >= 80 ? "h-full bg-warn" : "h-full bg-ink"} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ allowance?: string }> }) {
  const me = await requireAdmin();
  const [view, today, month, active, sp] = await Promise.all([
    allowanceView(me.agencyId),
    usageToday(me.agencyId, me.id),
    usageThisMonth(me.agencyId),
    activeCarers(me.agencyId, monthOf(new Date())),
    searchParams,
  ]);
  const plan = view?.covered ? view.plans.find((p) => p.key === view.plan) : undefined;
  const cover = view ? carerCover(view, active) : null;

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // PLAN AND CREDITS"
        title="Plan and credits"
        intro="Your plan covers your active carers and gives you Persona Credits each month. Associate, Assist and Pushbot texts use credits; top up when you need more."
      />

      {sp.allowance === "paid" ? (
        <p role="status" className="mb-4 rounded-xl border border-ok/30 bg-ok-soft px-4 py-3 text-[14px] text-ok">
          Thank you. It shows here as soon as the payment is confirmed, usually within a minute.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Card className="p-5">
            <Label>Persona Credits</Label>
            {!view ? (
              <p className="mt-2 text-[14px] text-muted">
                Aultrum ID can&apos;t be reached right now, so the balance isn&apos;t shown. Texts and Assist carry on meanwhile, and each use is listed below.
              </p>
            ) : (
              <div className="mt-2 space-y-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <p className="font-serif text-[40px] leading-none text-ink tabular-nums">{view.balance.toLocaleString("en-GB")}</p>
                  <p className="text-[14px] text-muted">credits left</p>
                  {view.enforced ? (
                    view.covered ? <Badge tone="ok">Plan active</Badge> : <Badge tone="warn">No plan</Badge>
                  ) : (
                    <Badge tone="info">Billing not live yet: nothing is charged</Badge>
                  )}
                </div>
                {view.packs?.length && (view.covered || !view.enforced) ? (
                  <div>
                    <p className="mb-2 text-[14px] text-muted">Buy more. Unused credits carry over.</p>
                    <div className="flex flex-wrap gap-2">
                      {view.packs.map((p) => (
                        <CheckoutButton key={p.key} name="pack" value={p.key} className={ghostButtonClass}>
                          {pounds(p.pence)} · {p.credits.toLocaleString("en-GB")} credits
                        </CheckoutButton>
                      ))}
                    </div>
                  </div>
                ) : null}
                {view.enforced && !view.covered ? (
                  <p className="text-[14px] text-warn">Pushbot texts and Assist need a plan. Texts stop and Assist won&apos;t answer until one is chosen.</p>
                ) : null}
                <p className="text-[14px]">
                  <a className={linkClass} href={view.manageUrl} target="_blank" rel="noreferrer">
                    Automatic top-ups, cards and invoices in Aultrum Workspace
                  </a>
                  <span className="text-muted">{view.autoTopUp ? " · tops up automatically" : ""}</span>
                </p>
              </div>
            )}
          </Card>

          {view ? (
            <section aria-labelledby="plan">
              <h2 id="plan" className="mb-3 font-serif text-[22px] text-ink">
                Your plan
              </h2>
              <Card className="p-5">
                <p className="text-[14px] text-ink">
                  <span className="font-medium">
                    {active.toLocaleString("en-GB")} active carer{active === 1 ? "" : "s"}
                  </span>{" "}
                  so far this month{cover ? ` of ${cover.included.toLocaleString("en-GB")} covered` : ""}.{" "}
                  <span className="text-muted">Only carers who worked a visit count.</span>
                </p>
                {cover ? (
                  <p className="mt-1.5 text-[14px] text-muted">
                    {cover.extra
                      ? `Increased Allowance: ${cover.extra} extra at ${pounds(view.extraCarerPence!)} each, ${pounds(cover.pence)} for this month so far.`
                      : `More carers are ${pounds(view.extraCarerPence!)} each a month, billed as an Increased Allowance.`}
                  </p>
                ) : null}
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {view.plans.map((p) => (
                    <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-ink">
                          {p.name.replace(/^Flowstate /, "")}
                          {p.contact ? null : <span className="font-normal text-muted"> · {pounds(p.pence)} a month</span>}
                        </p>
                        <p className="text-[13px] text-muted">{p.line}</p>
                      </div>
                      {plan?.key === p.key ? (
                        <Badge tone="ok">Current</Badge>
                      ) : p.contact ? (
                        <a className={ghostButtonClass} href={view.contactUrl ?? view.manageUrl} target="_blank" rel="noreferrer">
                          Talk to us
                        </a>
                      ) : plan ? (
                        <a className={ghostButtonClass} href={view.manageUrl} target="_blank" rel="noreferrer">
                          Change
                        </a>
                      ) : (
                        <CheckoutButton name="plan" value={p.key} className={buttonClass}>
                          Choose
                        </CheckoutButton>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}

          <section aria-labelledby="month">
            <h2 id="month" className="mb-3 font-serif text-[22px] text-ink">
              This month
            </h2>
            <Table head={["What", "How many", "Outcome"]} empty="Nothing used yet this month.">
              {month.map((r) => (
                <tr key={`${r.action}-${r.outcome}`}>
                  <Td>{ACTION_LABEL[r.action] ?? r.action}</Td>
                  <Td className="tabular-nums">{r.quantity.toLocaleString("en-GB")}</Td>
                  <Td>
                    <Badge tone={OUTCOME[r.outcome]?.tone ?? "muted"}>{OUTCOME[r.outcome]?.label ?? r.outcome}</Badge>
                  </Td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-[13px] text-muted">A long text counts once per 160 characters. A text received always gets an answer, even with no credits left.</p>
          </section>
        </div>

        <aside className="space-y-4">
          <Card className="space-y-4 p-5">
            <Label>Today&apos;s limits</Label>
            <Meter label="Your Assist answers" used={today.assistMine.used} limit={today.assistMine.limit} />
            <Meter label="Assist answers, whole organisation" used={today.assistOrganisation.used} limit={today.assistOrganisation.limit} />
            <Meter label="Pushbot texts sent" used={today.texts.used} limit={today.texts.limit} />
            <p className="text-[13px] text-muted">Limits reset at midnight (UTC). Associate routines count as Assist answers.</p>
          </Card>

          {view?.prices.length ? (
            <Card className="p-5">
              <Label>What things cost</Label>
              <ul className="mt-2 space-y-2 text-[14px]">
                {view.prices.map((p) => (
                  <li key={p.action} className="flex justify-between gap-3">
                    <span className="text-ink">
                      {p.label}
                      <span className="block text-[12px] text-faint">{p.unit}</span>
                    </span>
                    <span className="whitespace-nowrap tabular-nums text-muted">
                      {p.credits} credit{p.credits === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </aside>
      </div>
    </Page>
  );
}
