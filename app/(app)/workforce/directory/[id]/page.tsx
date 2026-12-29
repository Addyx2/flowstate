import Link from "next/link";
import { notFound } from "next/navigation";

import { addCheck, setCarerGender, setCarerLanguages, setCarerStatus } from "@/app/(app)/workforce/actions";
import { ActionForm } from "@/components/ActionForm";
import { RapportMark, ReadinessMark } from "@/components/Levels";
import { flaggedCount, ObjectTabs, QualifiersTab } from "@/components/QualifiersTab";
import { Badge, Card, cn, Details, Field, inputClass, Label, linkClass, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { CASE_KINDS, caseLabel } from "@/lib/carer-profile";
import { complianceRows, STATE_LABEL, STATE_TONE } from "@/lib/checks";
import { prisma } from "@/lib/db";
import { ago, fmtRange, fullName } from "@/lib/format";
import { CARER_GENDERS } from "@/lib/gender";
import { packageHref, packageLabel } from "@/lib/package-types";
import { carerShiftScores, pairLevel, rapportPairs, READINESS_LIGHT, type ReadinessLevel } from "@/lib/qualifiers";

import { addCommentAction, closeCaseAction, openCaseAction, removeCommentAction } from "./actions";

export const metadata = { title: "Carer profile" };

const STATUS_TONE = { ACTIVE: "ok", ONBOARDING: "info", INACTIVE: "muted" } as const;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-medium">{title}</h2>
        {aside ? <span className="text-[13px] text-muted">{aside}</span> : null}
      </div>
      {children}
    </Card>
  );
}

export default async function CarerProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireOffice();
  const { id } = await params;
  const { tab } = await searchParams;
  const carer = await prisma.carer.findFirst({
    where: { id, agencyId: user.agencyId },
    include: {
      checks: { orderBy: { createdAt: "desc" } },
      teams: { include: { package: true }, orderBy: [{ primary: "desc" }, { joinedAt: "asc" }] },
      cases: { include: { openedBy: { select: { name: true } } }, orderBy: [{ status: "asc" }, { openedAt: "desc" }] },
      comments: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } },
      praise: { orderBy: { createdAt: "desc" }, take: 3, include: { package: { select: { name: true } } } },
    },
  });
  if (!carer) notFound();

  const object = { kind: "carer", id: carer.id } as const;
  const header = (
    <PageHeader
      eyebrow="WORKFORCE // DIRECTORY // CARER"
      title={fullName(carer)}
      intro={[carer.jobTitle, carer.postcode, carer.aultrumSub ? "On the Aultrum carer app" : null].filter(Boolean).join(" · ")}
      actions={
        <>
          <Badge tone={STATUS_TONE[carer.status]}>{carer.status}</Badge>
          <Link href={`/shifts/manage?carer=${carer.id}`} className={linkClass}>
            All shifts →
          </Link>
        </>
      }
    />
  );
  const flagged = await flaggedCount(user.agencyId, object);
  if (tab === "qualifiers") {
    return (
      <Page>
        {header}
        <ObjectTabs object={object} active="qualifiers" flagged={flagged} />
        <QualifiersTab agencyId={user.agencyId} object={object} />
      </Page>
    );
  }

  const now = new Date();
  const [scores, pairs, roles, punctuality, requests, hours] = await Promise.all([
    carerShiftScores(user.agencyId, carer.id, now),
    rapportPairs(user.agencyId, now, { carerId: carer.id }),
    prisma.jobRole.findMany({ where: { agencyId: user.agencyId } }),
    prisma.signal.groupBy({ by: ["kind"], where: { agencyId: user.agencyId, carerId: carer.id, kind: { in: ["ON_TIME", "LATE", "NO_SHOW"] }, at: { gte: new Date(now.getTime() - 28 * 86_400_000) } }, _count: true }),
    prisma.shiftRequest.findMany({ where: { agencyId: user.agencyId, carerId: carer.id, OR: [{ status: "PENDING" }, { status: "APPROVED", endAt: { gte: now } }] }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.shift.findMany({ where: { agencyId: user.agencyId, carerId: carer.id, status: "COMPLETED", startAt: { gte: new Date(now.getTime() - 28 * 86_400_000) } }, select: { startAt: true, endAt: true } }),
  ]);
  const count = (k: string) => punctuality.find((p) => p.kind === k)?._count ?? 0;
  const visits = count("ON_TIME") + count("LATE");
  const onTime = visits ? Math.round((count("ON_TIME") / visits) * 100) : null;
  const hoursDone = Math.round(hours.reduce((h, s) => h + (s.endAt.getTime() - s.startAt.getTime()) / 3_600_000, 0));
  const rapportBy = new Map(pairs.map((p) => [p.packageId, pairLevel(p)]));
  const checks = complianceRows([carer], roles, new Map(scores[0] ? [[carer.id, scores[0].shift.startAt]] : []), now);
  const openCases = carer.cases.filter((c) => c.status === "OPEN");
  const lights = { green: 0, orange: 0, red: 0 };
  for (const s of scores) lights[READINESS_LIGHT[s.level]]++;
  // Reasons on every coming shift are said once, above the list.
  const everywhere = scores.length > 1 ? scores[0]!.reasons.filter((r) => scores.every((x) => x.reasons.includes(r))) : [];

  const stat = (value: string, label: string, tone?: string) => (
    <div className="rounded-xl border border-line bg-card px-4 py-3">
      <p className={cn("font-serif text-[28px] leading-none", tone)}>{value}</p>
      <p className="mt-1.5 text-[12px] text-muted">{label}</p>
    </div>
  );

  return (
    <Page>
      {header}
      <ObjectTabs object={object} active="overview" flagged={flagged} />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-card px-4 py-3">
          {scores.length ? (
            <p className="flex items-center gap-3 text-[15px]">
              {(["green", "orange", "red"] as const).map((k) => (
                <span key={k} className={cn("flex items-center gap-1.5", lights[k] ? "text-ink" : "text-faint opacity-60")}>
                  <ReadinessMark level={(k === "green" ? "Good" : k === "orange" ? "Fair" : "Poor") as ReadinessLevel} text={false} />
                  {lights[k]}
                </span>
              ))}
            </p>
          ) : (
            <p className="font-serif text-[28px] leading-none">—</p>
          )}
          <p className="mt-2 text-[12px] text-muted">Readiness, next {scores.length} shift{scores.length === 1 ? "" : "s"}</p>
        </div>
        {stat(onTime === null ? "—" : `${onTime}%`, "Visits on time, last 28 days")}
        {stat(`${hoursDone} h`, "Worked, last 28 days")}
        {stat(String(openCases.length), `Open case${openCases.length === 1 ? "" : "s"}`, openCases.length ? "text-warn" : undefined)}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Section title="Next shifts" aside="Readiness from the four Layers">
            {scores.length === 0 ? <p className="text-[14px] text-muted">Nothing booked in the next two weeks.</p> : null}
            {everywhere.length ? (
              <p className="mb-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">On every shift: {everywhere.join(" · ")}. Fixing it improves every shift.</p>
            ) : null}
            <ul className="divide-y divide-divider">
              {scores.map(({ shift: s, level, reasons, good, rapport }) => (
                <li key={s.id} className="flex items-start gap-4 py-3">
                  <ReadinessMark level={level} size="md" text={false} />
                  <div className="min-w-0 flex-1 text-[14px]">
                    <p>
                      {fmtRange(s.startAt, s.endAt)} ·{" "}
                      <Link href={packageHref(s.package)} className={linkClass}>
                        {s.package.name}
                      </Link>
                      {s.jobRole ? <span className="text-muted"> · {s.jobRole.name}</span> : null}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted">
                      <ReadinessMark level={level} />
                      {" · "}
                      <RapportMark level={rapport} />
                      {" · "}
                      {[...reasons.filter((r) => !everywhere.includes(r)), ...good].join(" · ") || (everywhere.length ? "nothing else to watch" : "nothing to watch")}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Packages" aside={`${carer.teams.length} team${carer.teams.length === 1 ? "" : "s"}`}>
            {carer.teams.length === 0 ? <p className="text-[14px] text-muted">Not on any Package&rsquo;s team yet.</p> : null}
            <ul className="divide-y divide-divider text-[14px]">
              {carer.teams.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span>
                    <Link href={packageHref(t.package)} className={linkClass}>
                      {t.package.name}
                    </Link>
                    <span className="text-muted"> · {packageLabel(t.package.kind)}</span>
                    {t.primary ? (
                      <Badge tone="info" raw>
                        Primary
                      </Badge>
                    ) : null}
                  </span>
                  <RapportMark level={rapportBy.get(t.packageId) ?? "New"} />
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Cases" aside={`${openCases.length} open`}>
            {carer.cases.length === 0 ? <p className="mb-3 text-[14px] text-muted">No cases. Supervisions, spot checks, concerns and absences go here.</p> : null}
            <ul className="mb-4 space-y-3">
              {carer.cases.map((c) => (
                <li key={c.id} className={cn("rounded-xl border p-3.5", c.status === "OPEN" ? "border-line" : "border-divider bg-subtle/50")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[14px]">
                      <Badge tone={c.status === "OPEN" ? "warn" : "muted"} raw>
                        {caseLabel(c.kind)}
                      </Badge>{" "}
                      <span className="text-ink">{c.title}</span>
                    </p>
                    <span className="text-[12px] text-muted">
                      {c.status === "OPEN" ? `Opened ${day(c.openedAt)}` : `Closed ${day(c.closedAt!)}`}
                      {c.openedBy ? ` by ${c.openedBy.name}` : ""}
                      {c.status === "OPEN" && c.dueOn ? ` · next step ${day(c.dueOn)}` : ""}
                    </span>
                  </div>
                  {c.detail ? <p className="mt-1.5 whitespace-pre-wrap text-[13px] text-muted">{c.detail}</p> : null}
                  {c.outcome ? <p className="mt-1.5 text-[13px]">Outcome: {c.outcome}</p> : null}
                  <div className="mt-2">
                    <Details summary={c.status === "OPEN" ? "Close the case" : "Reopen"}>
                      <ActionForm action={closeCaseAction} submit={c.status === "OPEN" ? "Close case" : "Reopen case"} quiet>
                        <input type="hidden" name="carerId" value={carer.id} />
                        <input type="hidden" name="caseId" value={c.id} />
                        {c.status === "OPEN" ? (
                          <Field label="Outcome">
                            <input name="outcome" maxLength={500} placeholder="e.g. Supervision done, next in three months" className={inputClass} />
                          </Field>
                        ) : null}
                      </ActionForm>
                    </Details>
                  </div>
                </li>
              ))}
            </ul>
            <Details summary="Open a case">
              <ActionForm key={carer.cases.length} action={openCaseAction} submit="Open case">
                <input type="hidden" name="carerId" value={carer.id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Type">
                    <select name="kind" className={inputClass}>
                      {CASE_KINDS.map((k) => (
                        <option key={k.kind} value={k.kind}>
                          {k.label}: {k.hint}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Next step due">
                    <input name="dueOn" type="date" className={inputClass} />
                  </Field>
                </div>
                <Field label="Title">
                  <input name="title" required maxLength={120} placeholder="e.g. Quarterly supervision" className={inputClass} />
                </Field>
                <Field label="Detail">
                  <textarea name="detail" rows={3} maxLength={2000} className={inputClass} />
                </Field>
                <p className="text-xs text-muted">About the carer&rsquo;s work only. No health details of the people they support; for absences, dates and type only.</p>
              </ActionForm>
            </Details>
          </Section>

          <Section title="Comments" aside="Signed with each coordinator's account">
            <ActionForm key={carer.comments.length} action={addCommentAction} submit="Add comment" quiet className="mb-4">
              <input type="hidden" name="carerId" value={carer.id} />
              <textarea name="body" rows={2} required maxLength={1000} placeholder={`A note about ${carer.firstName} for the other coordinators…`} className={inputClass} />
            </ActionForm>
            {carer.comments.length === 0 ? <p className="text-[14px] text-muted">No comments yet.</p> : null}
            <ul className="space-y-3">
              {carer.comments.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] text-accent">{c.author.name.slice(0, 1)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px]">
                      <span className="text-ink">{c.author.id === user.id ? "You" : c.author.name}</span>
                      <span className="text-muted"> · {ago(c.createdAt)}</span>
                    </p>
                    <p className="whitespace-pre-wrap text-[14px]">{c.body}</p>
                  </div>
                  {c.author.id === user.id ? (
                    <form action={removeCommentAction}>
                      <input type="hidden" name="carerId" value={carer.id} />
                      <input type="hidden" name="commentId" value={c.id} />
                      <button className="text-[12px] text-muted hover:text-bad">Remove</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div className="space-y-5">
          <Card>
            <Label>Details</Label>
            <dl className="space-y-2 text-[14px]">
              {[
                ["Email", carer.email],
                ["Phone", carer.phone],
                ["Postcode", carer.postcode],
                ["Weekly hours limit", `${carer.maxWeeklyHours} hours`],
                ["Gender", carer.gender],
                ["Languages", carer.languages.join(", ") || null],
                ["Carer app", carer.aultrumSub ? "Connected" : "Not yet"],
                ["With you since", day(carer.createdAt)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-right">{v ?? "—"}</dd>
                </div>
              ))}
            </dl>
            <form action={setCarerStatus} className="mt-4 flex gap-2">
              <input type="hidden" name="carerId" value={carer.id} />
              <select name="status" defaultValue={carer.status} className={inputClass} aria-label="Status">
                <option value="ONBOARDING">Onboarding</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <button className="rounded-lg border border-line px-3 text-[13px] hover:border-faint">Set</button>
            </form>
            <form action={setCarerGender} className="mt-2 flex gap-2">
              <input type="hidden" name="carerId" value={carer.id} />
              <select name="gender" defaultValue={carer.gender ?? ""} className={inputClass} aria-label="Gender">
                <option value="">Gender not recorded</option>
                {CARER_GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <button className="rounded-lg border border-line px-3 text-[13px] hover:border-faint">Set</button>
            </form>
            <p className="mt-1.5 text-[12px] text-faint">Only used to honour a person&apos;s preferred carer gender.</p>
            <form action={setCarerLanguages} className="mt-3 flex gap-2">
              <input type="hidden" name="carerId" value={carer.id} />
              <input name="languages" maxLength={200} defaultValue={carer.languages.join(", ")} placeholder="Languages, e.g. Urdu, Punjabi" className={inputClass} aria-label="Languages besides English" />
              <button className="rounded-lg border border-line px-3 text-[13px] hover:border-faint">Set</button>
            </form>
            <p className="mt-1.5 text-[12px] text-faint">Languages besides English, as they told you. Don&apos;t record ethnicity.</p>
          </Card>

          <Card>
            <div className="mb-3 flex items-baseline justify-between">
              <Label>Training and checks</Label>
              <Link href="/workforce/onboarding/checks" className="text-[13px] text-accent hover:underline">
                All checks
              </Link>
            </div>
            <ul className="divide-y divide-divider text-[14px]">
              {checks.map((r) => (
                <li key={`${r.kind}-${r.name}`} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {r.item}
                    <span className="block text-[12px] text-muted">{r.expiresAt ? `${r.daysLeft! < 0 ? "Expired" : "Expires"} ${day(r.expiresAt)}` : r.state === "MISSING" ? "Not on file" : "No expiry"}</span>
                  </span>
                  <Badge tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</Badge>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <Details summary="Record a check or training">
                <ActionForm key={carer.checks.length} action={addCheck} submit="Record">
                  <input type="hidden" name="carerId" value={carer.id} />
                  <Field label="Type">
                    <select name="kind" className={inputClass}>
                      <option value="TRAINING">Training</option>
                      <option value="DBS">DBS</option>
                      <option value="RIGHT_TO_WORK">Right to work</option>
                      <option value="REFERENCE">Reference</option>
                    </select>
                  </Field>
                  <Field label="Name">
                    <input name="name" required maxLength={80} placeholder="e.g. Moving and handling" className={inputClass} />
                  </Field>
                  <Field label="Expires">
                    <input name="expiresAt" type="date" className={inputClass} />
                  </Field>
                </ActionForm>
              </Details>
            </div>
          </Card>

          {requests.length ? (
            <Card>
              <div className="mb-3 flex items-baseline justify-between">
                <Label>Requests</Label>
                <Link href="/shifts/requests" className="text-[13px] text-accent hover:underline">
                  Answer
                </Link>
              </div>
              <ul className="space-y-2 text-[14px]">
                {requests.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span>
                      {r.kind === "TIME_OFF" ? "Time off" : r.kind === "SWAP" ? "Swap" : "Extra shifts"}
                      {r.startAt && r.endAt ? <span className="block text-[12px] text-muted">{`${day(r.startAt)} – ${day(r.endAt)}`}</span> : null}
                    </span>
                    <Badge tone={r.status === "PENDING" ? "warn" : "ok"}>{r.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <Label>Praise</Label>
            {carer.praise.length === 0 ? <p className="text-[14px] text-muted">None yet.</p> : null}
            <ul className="space-y-3 text-[14px]">
              {carer.praise.map((p) => (
                <li key={p.id}>
                  &ldquo;{p.message}&rdquo;
                  <span className="block text-[12px] text-muted">
                    {p.fromName}
                    {p.package ? ` · ${p.package.name}` : ""} · {ago(p.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </Page>
  );
}
