import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/ActionForm";
import { CaseFactors } from "@/components/CaseFactors";
import { AskAssociate } from "@/components/assist/AskAssociate";
import {
  Badge,
  Card,
  cn,
  Details,
  Field,
  inputClass,
  Label,
  linkClass,
  Page,
  PageHeader,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import {
  CATEGORY,
  caseInclude,
  caseRef,
  SEVERITY,
  STAGE,
  STAGES,
} from "@/lib/cases";
import { prisma } from "@/lib/db";
import { ago, fmtRange, fullName } from "@/lib/format";

import {
  moveStage,
  newStep,
  postUpdate,
  saveDetails,
  toggleStep,
} from "../actions";

export const dynamic = "force-dynamic";

const SEVERITY_TONE = { LOW: "muted", MEDIUM: "warn", HIGH: "bad" } as const;
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

async function load(agencyId: string, id: string) {
  return prisma.incident.findFirst({
    where: { id, agencyId },
    include: {
      ...caseInclude,
      steps: { orderBy: { order: "asc" } },
      entries: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { name: true } } },
      },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const c = await load(user.agencyId, (await params).id);
  return { title: c ? `${caseRef(c.number)} · Cases` : "Cases" };
}

export default async function CasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const c = await load(user.agencyId, (await params).id);
  if (!c) notFound();
  const people = await prisma.user.findMany({
    where: { agencyId: user.agencyId, deactivatedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const ref = caseRef(c.number);
  const at = STAGES.indexOf(c.stage);
  const next = STAGES[at + 1];
  const done = c.steps.filter((s) => s.doneAt).length;
  const context = `Case ${ref}, caseId ${c.id}`;

  return (
    <Page>
      <PageHeader
        eyebrow={`CASES // ${ref}`}
        title={c.title}
        intro={`${CATEGORY[c.category].label} · reported ${ago(c.createdAt)}${c.reportedBy ? ` by ${c.reportedBy.name}` : ""}`}
        actions={
          <Badge
            tone={SEVERITY_TONE[c.severity]}
          >{`${SEVERITY[c.severity]} severity`}</Badge>
        }
      />

      {/* Where the case is, and the one next move. */}
      <Card className="mb-6">
        <ol className="mb-4 grid grid-cols-4 gap-2">
          {STAGES.map((s, i) => (
            <li key={s} className="text-center">
              <span
                className={cn(
                  "mb-1.5 block h-1.5 rounded-full",
                  i <= at
                    ? c.stage === "RESOLVED"
                      ? "bg-ok"
                      : "bg-ink"
                    : "bg-line",
                )}
              />
              <span
                className={cn(
                  "text-[12px]",
                  i === at ? "font-medium text-ink" : "text-muted",
                )}
              >
                {STAGE[s].label}
              </span>
            </li>
          ))}
        </ol>
        {next ? (
          <ActionForm
            action={moveStage}
            submit={STAGE[c.stage].next ?? "Move on"}
            className="flex flex-wrap items-end gap-3 space-y-0"
          >
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="stage" value={next} />
            {next === "RESOLVED" ? (
              <input
                name="outcome"
                required
                maxLength={1000}
                placeholder="How was it resolved?"
                className={cn(inputClass, "min-w-[260px] flex-1")}
              />
            ) : null}
            {done < c.steps.length ? (
              <p className="w-full text-[12px] text-faint">
                {c.steps.length - done} of {c.steps.length} steps still open.
              </p>
            ) : null}
          </ActionForm>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-ok">
              Resolved {c.resolvedAt ? ago(c.resolvedAt) : ""}: {c.outcome}
            </p>
            <ActionForm action={moveStage} submit="Reopen" quiet>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="stage" value="ACTION" />
            </ActionForm>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {c.stage !== "RESOLVED" ? (
            <CaseFactors agencyId={user.agencyId} caseId={c.id} />
          ) : null}
          <Card>
            <div className="mb-3 flex items-baseline justify-between">
              <Label>Steps</Label>
              <span
                className={cn(
                  "text-[13px]",
                  done === c.steps.length ? "text-ok" : "text-muted",
                )}
              >
                {done}/{c.steps.length} done
              </span>
            </div>
            <ul className="divide-y divide-line">
              {c.steps.map((s) => (
                <li key={s.id}>
                  <form
                    action={toggleStep}
                    className="flex items-start gap-3 py-2.5"
                  >
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="stepId" value={s.id} />
                    <input
                      type="hidden"
                      name="done"
                      value={s.doneAt ? "no" : "yes"}
                    />
                    <button
                      aria-label={
                        s.doneAt
                          ? `Mark not done: ${s.text}`
                          : `Mark done: ${s.text}`
                      }
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[12px]",
                        s.doneAt
                          ? "border-ok bg-ok text-white"
                          : "border-line hover:border-faint",
                      )}
                    >
                      {s.doneAt ? "✓" : ""}
                    </button>
                    <span
                      className={cn(
                        "text-[14px]",
                        s.doneAt
                          ? "text-muted line-through decoration-faint"
                          : "text-ink",
                      )}
                    >
                      {s.text}
                    </span>
                  </form>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <Details summary="Add a step">
                <ActionForm action={newStep} submit="Add">
                  <input type="hidden" name="id" value={c.id} />
                  <input
                    name="text"
                    required
                    maxLength={200}
                    className={inputClass}
                    placeholder="e.g. Spot check at the next visit"
                  />
                </ActionForm>
              </Details>
            </div>
          </Card>

          <Card>
            <Label>Timeline</Label>
            <ActionForm
              action={postUpdate}
              submit="Add update"
              className="mb-4"
            >
              <input type="hidden" name="id" value={c.id} />
              <textarea
                name="body"
                required
                rows={2}
                maxLength={1000}
                className={inputClass}
                placeholder="What happened next? People, times and actions only."
              />
            </ActionForm>
            <ol className="space-y-3 border-l border-line pl-4">
              {c.entries.map((e) => (
                <li key={e.id}>
                  <p
                    className={cn(
                      "text-[14px]",
                      e.kind === "NOTE" ? "text-ink" : "text-muted",
                    )}
                  >
                    {e.body}
                  </p>
                  <p className="text-[11px] text-faint">
                    {e.author?.name ?? "Flowstate"} · {when.format(e.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <p className="mb-3 text-[15px] font-medium text-ink">Work it through with Associate</p>
            <AskAssociate
              context={context}
              prompts={[
                `What should I do next on ${ref}?`,
                `Who could cover while we look into ${ref}?`,
                `Draft a short update on ${ref} for the family (no care details)`,
              ]}
            />
          </Card>

          <Card>
            <Label>Details</Label>
            <dl className="space-y-2 text-[13px]">
              <div>
                <dt className="text-faint">Happened</dt>
                <dd>{when.format(c.occurredAt)}</dd>
              </div>
              {c.shift ? (
                <div>
                  <dt className="text-faint">Visit</dt>
                  <dd>
                    <Link href={`/shifts/${c.shift.id}`} className={linkClass}>
                      {fmtRange(c.shift.startAt, c.shift.endAt)}
                    </Link>
                  </dd>
                </div>
              ) : null}
              {c.package ? (
                <div>
                  <dt className="text-faint">Package</dt>
                  <dd>
                    <Link
                      href={`/packages/${c.package.id}`}
                      className={linkClass}
                    >
                      {c.package.name}
                    </Link>
                  </dd>
                </div>
              ) : null}
              {c.carer ? (
                <div>
                  <dt className="text-faint">Carer</dt>
                  <dd>
                    <Link
                      href={`/workforce/directory/${c.carer.id}`}
                      className={linkClass}
                    >
                      {fullName(c.carer)}
                    </Link>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-faint">Care-records reference</dt>
                <dd>
                  {c.careRecordRef ?? (
                    <span className="text-faint">None yet</span>
                  )}
                </dd>
              </div>
              {c.summary ? (
                <div>
                  <dt className="text-faint">What happened</dt>
                  <dd className="whitespace-pre-wrap">{c.summary}</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-4">
              <Details summary="Owner, severity and due date">
                <ActionForm action={saveDetails} submit="Save">
                  <input type="hidden" name="id" value={c.id} />
                  <Field label="Owner">
                    <select
                      name="ownerId"
                      defaultValue={c.ownerId ?? ""}
                      className={inputClass}
                    >
                      <option value="">Nobody</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Severity">
                    <select
                      name="severity"
                      defaultValue={c.severity}
                      className={inputClass}
                    >
                      {Object.entries(SEVERITY).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Due">
                    <input
                      type="date"
                      name="dueOn"
                      defaultValue={c.dueOn?.toISOString().slice(0, 10) ?? ""}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Care-records reference">
                    <input
                      name="careRecordRef"
                      defaultValue={c.careRecordRef ?? ""}
                      maxLength={120}
                      className={inputClass}
                    />
                  </Field>
                </ActionForm>
              </Details>
            </div>
            <p className="mt-3 text-[12px] text-faint">
              Owner: {c.owner?.name ?? "nobody"}
              {c.dueOn ? ` · due ${c.dueOn.toISOString().slice(0, 10)}` : ""}
            </p>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
