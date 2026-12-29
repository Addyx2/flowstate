import Link from "next/link";

import { Badge, Details, Empty, Label, Page, PageHeader, Table, Tabs, Td } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { REASONS, VIA, type Reason } from "@/lib/decision-words";
import { OUTCOMES, outcomeOf, readDecisions, tookFirst, type Outcome } from "@/lib/decisions";
import { prisma } from "@/lib/db";
import { ago, fmtRange, fullName } from "@/lib/format";

import { Why } from "../../../shifts/Why";
import { SETTINGS_TABS } from "../tabs";

export const metadata = { title: "Decisions" };

const DAYS = 90;
const SHOWN = 50;
const COLUMNS: { head: string; of: Outcome[] }[] = [
  { head: "On time", of: ["ON_TIME", "DONE"] },
  { head: "Late", of: ["LATE"] },
  { head: "No check-in", of: ["NO_CHECK_IN"] },
  { head: "Carer pulled out", of: ["SWAPPED", "CARER_CANCELLED"] },
  { head: "Changed by the office", of: ["TAKEN_OFF", "HANDED_OVER", "CANCELLED"] },
  { head: "Coming up", of: ["COMING_UP"] },
];

export default async function DecisionsPage() {
  const user = await requireAdmin();
  const now = new Date();
  const all = (await readDecisions(user.agencyId, DAYS, now)).map((d) => ({ ...d, outcome: outcomeOf(d, now), first: tookFirst(d) }));
  const reports = await prisma.answerReport.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "desc" }, take: 20 });
  const groups = [
    { name: "Took the first suggestion", rows: all.filter((d) => d.first === true) },
    { name: "Chose someone else", rows: all.filter((d) => d.first === false) },
    { name: "Nobody was clear to suggest", rows: all.filter((d) => d.first === null) },
  ].filter((g) => g.rows.length);
  const reasons = Object.entries(REASONS)
    .map(([key, label]) => ({ label, n: all.filter((d) => d.reason === key).length }))
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n);

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // SETTINGS"
        title="Decisions"
        intro="Who was suggested for each shift, who was chosen, why, and how it went. Look here if a carer asks why they weren't chosen, or what you hold about them. It doesn't change suggestions by itself, and it isn't a score of anyone."
      />
      <Tabs tabs={SETTINGS_TABS} active="/account/settings/decisions" />
      {all.length === 0 ? (
        <Empty>Nothing yet. Book someone on an open shift and it will show here.</Empty>
      ) : (
        <>
          <Label>LAST {DAYS} DAYS</Label>
          <Table head={["Suggestion", "Booked", ...COLUMNS.map((c) => c.head)]}>
            {groups.map((g) => (
              <tr key={g.name}>
                <Td>{g.name}</Td>
                <Td>{g.rows.length}</Td>
                {COLUMNS.map((c) => (
                  <Td key={c.head} className="text-muted">
                    {g.rows.filter((d) => c.of.includes(d.outcome)).length}
                  </Td>
                ))}
              </tr>
            ))}
          </Table>
          {reasons.length ? <p className="mt-3 text-body text-muted">Reasons given: {reasons.map((r) => `${r.label.toLowerCase()} (${r.n})`).join(", ")}.</p> : null}

          <div className="mt-12">
            <Label>LATEST</Label>
            <div className="space-y-2">
              {all.slice(0, SHOWN).map((d) => {
                const top = d.options.find((o) => o.rank === 1);
                const chosen = d.options.find((o) => o.carerId === d.carerId);
                return (
                  <article key={d.id} className="rounded-2xl border border-line bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/shifts/${d.shiftId}`} className="tap hover:text-accent">
                          {fullName(d.carer)} for {fmtRange(d.startAt, d.endAt)} at {d.package.name}
                        </Link>
                        <p className="text-body text-muted">
                          {d.first === true
                            ? "The first suggestion"
                            : d.first === null
                              ? "Nobody was clear to suggest"
                              : `${top ? `${fullName(top.carer)} was suggested first` : "Someone else was suggested first"}${d.rank ? `; ${d.carer.firstName} was number ${d.rank} of ${d.clearCount}` : ""}`}
                          {chosen?.blockers.length ? `. Flagged then: ${chosen.blockers.join(", ")}` : ""}
                        </p>
                        <p className="text-caption text-faint">
                          Booked {VIA[d.via] ?? d.via}, {ago(d.createdAt)}
                        </p>
                      </div>
                      <Badge tone={OUTCOMES[d.outcome].tone}>{OUTCOMES[d.outcome].label.toUpperCase()}</Badge>
                    </div>
                    <div className="mt-3 grid items-start gap-2 sm:grid-cols-2">
                      {d.options.length ? (
                        <Details summary="Who was suggested">
                          <ol className="space-y-1 text-caption text-muted">
                            {d.options
                              .filter((o) => o.rank)
                              .map((o) => (
                                <li key={o.id}>
                                  {o.rank}. {fullName(o.carer)}: {o.reasons.join(", ") || "available"}
                                </li>
                              ))}
                            {d.options.some((o) => o.rank) ? null : <li>Nobody was clear to work it.</li>}
                          </ol>
                        </Details>
                      ) : null}
                      {d.first === false ? (
                        <Details summary={d.reason ? `Why: ${REASONS[d.reason as Reason].toLowerCase()}` : "Say why"}>
                          <Why id={d.id} ask={`Why ${fullName(d.carer)}?`} saved={(d.reason as Reason) ?? undefined} />
                        </Details>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
            {all.length > SHOWN ? <p className="mt-3 text-body text-muted">Showing the latest {SHOWN} of {all.length}. The table counts them all.</p> : null}
          </div>
        </>
      )}
      {reports.length ? (
        <div className="mt-12">
          <Label>ANSWERS MARKED WRONG</Label>
          <div className="space-y-2">
            {reports.map((r) => (
              <Details key={r.id} summary={`${r.why}, ${ago(r.createdAt)}: ${r.question.slice(0, 80)}`}>
                <p className="whitespace-pre-wrap text-body text-muted">{r.answer}</p>
              </Details>
            ))}
          </div>
        </div>
      ) : null}
      <p className="mt-6 text-caption text-muted">Kept for two years, inside your organisation. Shifts made from a repeating week aren&apos;t logged, because nobody is choosing.</p>
    </Page>
  );
}
