import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, cn, Field, inputClass, linkClass, Page, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago, fmtDate } from "@/lib/format";
import { agencyBankHolidays, DIVISIONS, ukDayKey } from "@/lib/integrations/bank-holidays";
import { CATEGORIES, INTEGRATIONS, type Availability, type IntegrationDefinition } from "@/lib/integrations/catalog";

import { refreshNow, saveDivision } from "./actions";

export const metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

const STATE: Record<Availability, { label: string; tone: "ok" | "info" | "muted" }> = {
  live: { label: "Live", tone: "ok" },
  file: { label: "By file", tone: "info" },
  planned: { label: "Planned", tone: "muted" },
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className="text-[14px] text-ink">{children}</dd>
    </div>
  );
}

function IntegrationCard({ def, children, footer }: { def: IntegrationDefinition; children?: React.ReactNode; footer?: React.ReactNode }) {
  const state = STATE[def.availability];
  return (
    <Card className={cn("flex min-w-0 flex-col p-5", def.availability === "planned" && "self-start border-dashed bg-transparent")}>
      <div className="flex items-start justify-between gap-3">
        <p className={cn("text-[15px] font-medium", def.availability === "planned" ? "text-muted" : "text-ink")}>{def.name}</p>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <p className="mt-1.5 text-[14px] text-muted">{def.description}</p>
      {children ? <div className="mt-4 flex-1 space-y-3">{children}</div> : null}
      {footer ? <div className="mt-4 border-t border-line pt-3 text-[13px]">{footer}</div> : null}
    </Card>
  );
}

export default async function IntegrationsPage() {
  const me = await requireAdmin();
  const agencyId = me.agencyId;

  const [staff, staffLinked, carersInApp, carers, carersPlaced, packages, packagesPlaced, calendar] = await Promise.all([
    prisma.user.count({ where: { agencyId, role: { not: "CARER" }, deactivatedAt: null } }),
    prisma.user.count({ where: { agencyId, role: { not: "CARER" }, deactivatedAt: null, aultrumSub: { not: null } } }),
    prisma.carer.count({ where: { agencyId, status: { not: "INACTIVE" }, aultrumSub: { not: null } } }),
    prisma.carer.count({ where: { agencyId, status: { not: "INACTIVE" } } }),
    prisma.carer.count({ where: { agencyId, status: { not: "INACTIVE" }, lat: { not: null } } }),
    prisma.package.count({ where: { agencyId, active: true } }),
    prisma.package.count({ where: { agencyId, active: true, lat: { not: null } } }),
    agencyBankHolidays(agencyId),
  ]);
  const today = ukDayKey(new Date());
  const upcoming = [...calendar.days].filter(([d]) => d >= today).slice(0, 3);
  const division = me.agency.bankHolidayDivision as keyof typeof DIVISIONS;

  const details: Record<string, { body?: React.ReactNode; footer?: React.ReactNode }> = {
    "aultrum-id": {
      body: (
        <dl className="grid grid-cols-2 gap-3">
          <Fact label="Staff signing in with it">
            {staffLinked} of {staff}
          </Fact>
          <Fact label="Two-step">{me.agency.requireTwoStep ? "Required" : "Optional"}</Fact>
        </dl>
      ),
      footer: (
        <Link href="/account/organisation" className={linkClass}>
          Manage in Organisation →
        </Link>
      ),
    },
    "carer-app": {
      body: (
        <dl className="grid grid-cols-2 gap-3">
          <Fact label="Carers in the app">
            {carersInApp} of {carers}
          </Fact>
        </dl>
      ),
      footer: (
        <Link href="/account/links" className={linkClass}>
          Invite carers with a link →
        </Link>
      ),
    },
    postcodes: {
      body: (
        <dl className="grid grid-cols-2 gap-3">
          <Fact label="Carers located">
            {carersPlaced} of {carers}
          </Fact>
          <Fact label="Packages located">
            {packagesPlaced} of {packages}
          </Fact>
        </dl>
      ),
    },
    "bank-holidays": {
      body: (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <Fact label="Coming up">
              {upcoming.length ? (
                <ul>
                  {upcoming.map(([d, title]) => (
                    <li key={d}>
                      {fmtDate(new Date(`${d}T12:00:00Z`))}
                      <span className="block text-[12px] text-muted">{title}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                "None listed"
              )}
            </Fact>
            <Fact label="Updated">{calendar.fetchedAt ? `From GOV.UK ${ago(calendar.fetchedAt)}` : "Built-in England and Wales list until GOV.UK is reached"}</Fact>
          </dl>
          <ActionForm action={saveDivision} submit="Save">
            <Field label="Your bank holidays">
              <select name="division" defaultValue={division} className={inputClass}>
                {Object.entries(DIVISIONS).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          </ActionForm>
        </>
      ),
      footer: (
        <ActionForm action={refreshNow} submit="Update from GOV.UK now" quiet>
          <span className="sr-only">Fetch the latest calendar</span>
        </ActionForm>
      ),
    },
  };

  const live = INTEGRATIONS.filter((i) => i.availability === "live").length;
  const byFile = INTEGRATIONS.filter((i) => i.availability === "file").length;

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // INTEGRATIONS"
        title="Integrations"
        intro={`How Flowstate connects with the systems you already use. ${live} connections are live; ${byFile} come in by file through Import until a direct connection exists. Nothing here is shown as connected unless it is.`}
      />

      <div className="space-y-10">
        {CATEGORIES.map((cat) => {
          const defs = INTEGRATIONS.filter((i) => i.category === cat.id);
          if (!defs.length) return null;
          return (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
              <h2 id={`cat-${cat.id}`} className="font-serif text-[22px] text-ink">
                {cat.label}
              </h2>
              <p className="mb-4 mt-1 max-w-2xl text-[14px] text-muted">{cat.intro}</p>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {defs.map((def) => (
                  <IntegrationCard
                    key={def.key}
                    def={def}
                    footer={
                      details[def.key]?.footer ??
                      (def.availability === "file" ? (
                        <Link href={`/account/import?kind=${def.importKind}`} className={linkClass}>
                          Import a file →
                        </Link>
                      ) : undefined)
                    }
                  >
                    {details[def.key]?.body}
                  </IntegrationCard>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Page>
  );
}
