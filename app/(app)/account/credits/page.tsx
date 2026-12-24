import { Badge, Card, Label, linkClass, Page, PageHeader, Table, Td } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { allowanceView, usageThisMonth, usageToday } from "@/lib/credits";

export const metadata = { title: "Credits" };
export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = { sms_out: "Pushbot texts sent", sms_in: "Pushbot texts received", assist_turn: "Assist answers" };
const OUTCOME: Record<string, { label: string; tone: "ok" | "info" | "warn" | "bad" | "muted" }> = {
  CHARGED: { label: "Charged", tone: "ok" },
  NOT_ENFORCED: { label: "Not charged yet", tone: "info" },
  UNREACHABLE: { label: "Not charged (Aultrum ID unreachable)", tone: "muted" },
  REFUSED: { label: "Refused: no credits", tone: "bad" },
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

export default async function CreditsPage() {
  const me = await requireAdmin();
  const [view, today, month] = await Promise.all([allowanceView(me.agencyId), usageToday(me.agencyId, me.id), usageThisMonth(me.agencyId)]);

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // CREDITS"
        title="Credits"
        intro="Pushbot texts and Assist run on credits from your organisation's Allowance in Aultrum ID, the same credits Pleasant and Elements use. Daily limits stop any one day using too much."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Card className="p-5">
            <Label>Allowance</Label>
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
                {view.enforced && !view.covered ? (
                  <p className="text-[14px] text-warn">Pushbot texts and Assist need a plan. Texts stop and Assist won&apos;t answer until one is chosen.</p>
                ) : null}
                <p className="text-[14px]">
                  <a className={linkClass} href={view.manageUrl} target="_blank" rel="noreferrer">
                    Top up or change plan in Aultrum Workspace
                  </a>
                  <span className="text-muted">{view.autoTopUp ? " · tops up automatically" : ""}</span>
                </p>
              </div>
            )}
          </Card>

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
