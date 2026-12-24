import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  Card,
  cn,
  Details,
  Empty,
  Field,
  inputClass,
  Label,
  linkClass,
  Page,
  PageHeader,
} from "@/components/ui";
import {
  RAPPORT_STEP,
  schedulerConfigured,
  WATCH_TYPES,
} from "@/lib/associate";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago, fullName } from "@/lib/format";
import {
  CADENCE_LABELS,
  describeSchedule,
  WEEKDAY_NAMES,
  type Cadence,
} from "@/lib/schedule";

import {
  addRule,
  addWatch,
  setMyPhone,
  createRoutine,
  deleteDirective,
  deleteRoutine,
  markSeen,
  rewatch,
  runRoutineNow,
  setRoutineEnabled,
} from "./actions";

export const metadata = { title: "Associate" };
export const dynamic = "force-dynamic";

const at = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const quiet = "text-[13px] text-muted hover:text-ink";

export default async function AssociatePage() {
  const user = await requireOffice();
  const me = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      phone: true,
      agency: { select: { notifyEmail: true, notifyText: true } },
    },
  });
  const [routines, directives, carers, packages] = await Promise.all([
    prisma.routine.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
    prisma.directive.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
    prisma.carer.findMany({
      where: { agencyId: user.agencyId, status: { not: "INACTIVE" } },
      orderBy: { firstName: "asc" },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.package.findMany({
      where: { agencyId: user.agencyId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  const rules = directives.filter((d) => d.kind === "RULE");
  const watches = directives.filter((d) => d.kind === "WATCH");
  const fired = watches.filter((w) => w.status === "TRIGGERED");
  const watching = watches.filter((w) => w.status === "ACTIVE");
  const scheduled = schedulerConfigured();

  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // ASSOCIATE"
        title="Associate"
        intro="Standing work for Assist, saved to your account: routines it runs on a schedule, rules it follows for you, and things to watch for. Routines only look; any change still waits for you in Assist."
      />

      {!scheduled ? (
        <p className="mb-6 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[14px] text-warn">
          Routines and watches don&apos;t run on a schedule yet:
          Flowstate&apos;s scheduler needs setting up (a{" "}
          <code>CRON_SECRET</code>). You can still run a routine now.
        </p>
      ) : null}

      {fired.length ? (
        <section aria-labelledby="fired" className="mb-8">
          <h2 id="fired" className="mb-3 font-serif text-[22px] text-ink">
            Came true
          </h2>
          <div className="space-y-3">
            {fired.map((w) => (
              <Card
                key={w.id}
                className={cn("p-5", !w.seenAt && "border-accent/40")}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] text-muted">
                      {w.text} · {w.triggeredAt ? ago(w.triggeredAt) : ""}
                      {!w.seenAt ? (
                        <span className="ml-2">
                          <Badge tone="info">New</Badge>
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-[15px] text-ink">{w.note}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    {!w.seenAt ? (
                      <form action={markSeen}>
                        <input type="hidden" name="id" value={w.id} />
                        <button className={quiet}>Mark seen</button>
                      </form>
                    ) : null}
                    <form action={rewatch}>
                      <input type="hidden" name="id" value={w.id} />
                      <button className="text-[13px] text-accent hover:underline">
                        Watch again
                      </button>
                    </form>
                    <form action={deleteDirective}>
                      <input type="hidden" name="id" value={w.id} />
                      <button className={quiet}>Remove</button>
                    </form>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-2">
        <section aria-labelledby="routines" className="min-w-0">
          <h2 id="routines" className="font-serif text-[22px] text-ink">
            Routines
          </h2>
          <p className="mb-4 mt-1 text-[14px] text-muted">
            Assist runs these for you on a schedule and saves each run as one of
            your chats
            {process.env.RESEND_API_KEY
              ? ", and emails it to you if you like"
              : ""}
            .
          </p>
          <div className="space-y-3">
            {routines.length === 0 ? (
              <Empty>
                No routines yet. Try a morning briefing: &ldquo;What needs me
                today? Late visits, open shifts in the next 48 hours, and
                requests waiting.&rdquo;
              </Empty>
            ) : null}
            {routines.map((r) => (
              <Card
                key={r.id}
                className={cn("p-5", !r.enabled && "opacity-70")}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-ink">{r.name}</p>
                    <p className="text-[13px] text-muted">
                      {describeSchedule(
                        r.cadence as Cadence,
                        r.weekday,
                        r.time,
                      )}
                      {r.enabled
                        ? scheduled
                          ? ` · next ${at.format(r.nextRunAt)}`
                          : ""
                        : " · paused"}
                    </p>
                  </div>
                  {r.lastStatus === "FAILED" ? (
                    <Badge tone="bad">Last run failed</Badge>
                  ) : r.lastStatus === "OK" ? (
                    <Badge tone="ok">Ran {ago(r.lastRunAt!)}</Badge>
                  ) : (
                    <Badge>Not run yet</Badge>
                  )}
                </div>
                <p className="mt-3 whitespace-pre-wrap text-[14px] text-ink/85">
                  {r.prompt}
                </p>
                {r.lastStatus === "FAILED" && r.lastError ? (
                  <p className="mt-2 text-[13px] text-bad">{r.lastError}</p>
                ) : null}
                <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-3">
                  <ActionForm
                    action={runRoutineNow}
                    submit="Run now"
                    quiet
                    className="flex items-center gap-3 space-y-0"
                  >
                    <input type="hidden" name="id" value={r.id} />
                  </ActionForm>
                  {r.lastChatId ? (
                    <Link
                      href={`/persona/assist/c/${r.lastChatId}`}
                      className={cn(linkClass, "text-[13px]")}
                    >
                      Last result
                    </Link>
                  ) : null}
                  <form action={setRoutineEnabled} className="ml-auto">
                    <input type="hidden" name="id" value={r.id} />
                    <input
                      type="hidden"
                      name="enabled"
                      value={r.enabled ? "no" : "yes"}
                    />
                    <button className={quiet}>
                      {r.enabled ? "Pause" : "Resume"}
                    </button>
                  </form>
                  <form action={deleteRoutine}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className="text-[13px] text-muted hover:text-bad">
                      Delete
                    </button>
                  </form>
                </div>
              </Card>
            ))}
            <Details summary="New routine">
              <ActionForm action={createRoutine} submit="Save routine">
                <Field label="Name">
                  <input
                    name="name"
                    required
                    maxLength={60}
                    placeholder="Morning briefing"
                    className={inputClass}
                  />
                </Field>
                <Field label="What should Assist do?">
                  <textarea
                    name="prompt"
                    required
                    maxLength={1000}
                    rows={3}
                    placeholder="What needs me today? Late visits, open shifts in the next 48 hours, and requests waiting."
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="When">
                    <select
                      name="cadence"
                      defaultValue="WEEKDAYS"
                      className={inputClass}
                    >
                      {Object.entries(CADENCE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Day (weekly)">
                    <select
                      name="weekday"
                      defaultValue="1"
                      className={inputClass}
                    >
                      {WEEKDAY_NAMES.map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Time (UK)">
                    <input
                      name="time"
                      type="time"
                      required
                      defaultValue="07:30"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <label className="flex items-center gap-2 text-[14px] text-ink">
                  <input type="checkbox" name="emailResult" defaultChecked />{" "}
                  Email me each result
                </label>
              </ActionForm>
            </Details>
          </div>
        </section>

        <section aria-labelledby="directives" className="min-w-0">
          <h2 id="directives" className="font-serif text-[22px] text-ink">
            Directives
          </h2>
          <p className="mb-4 mt-1 text-[14px] text-muted">
            Yours alone. Rules shape how Assist works for you; they can only
            narrow what it does. Watches tell you when something becomes true.
          </p>

          <Card className="mb-4 p-5">
            <Label>Rules</Label>
            {rules.length ? (
              <ul className="mb-3 divide-y divide-line">
                {rules.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-start justify-between gap-3 py-2"
                  >
                    <span className="text-[14px] text-ink">{r.text}</span>
                    <form action={deleteDirective}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className={quiet}>Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-[14px] text-muted">None yet.</p>
            )}
            <ActionForm action={addRule} submit="Add rule">
              <Field label="New rule">
                <input
                  name="text"
                  maxLength={300}
                  placeholder="Offer shifts to the Package's own team first"
                  className={inputClass}
                />
              </Field>
            </ActionForm>
          </Card>

          <Card className="p-5">
            <Label>Watches</Label>
            {watching.length ? (
              <ul className="mb-3 divide-y divide-line">
                {watching.map((w) => (
                  <li
                    key={w.id}
                    className="flex items-start justify-between gap-3 py-2"
                  >
                    <span className="text-[14px] text-ink">{w.text}</span>
                    <form action={deleteDirective}>
                      <input type="hidden" name="id" value={w.id} />
                      <button className={quiet}>Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-[14px] text-muted">
                Nothing watched yet.
              </p>
            )}
            <p className="mb-3 text-[12px] text-faint">
              When one comes true you'll see it here and on the Watchboard
              {me.agency.notifyEmail ? ", by email" : ""}
              {me.agency.notifyText
                ? me.phone
                  ? ", and by text"
                  : ". Add a mobile to get texts too"
                : ""}
              .
            </p>
            {me.agency.notifyText ? (
              <Details
                summary={
                  me.phone ? "Your mobile for alerts" : "Add your mobile"
                }
              >
                <ActionForm action={setMyPhone} submit="Save">
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={me.phone ?? ""}
                    placeholder="07…"
                    className={inputClass}
                  />
                </ActionForm>
              </Details>
            ) : null}
            <Details summary="Let me know when…">
              <ActionForm action={addWatch} submit="Start watching">
                <Field label="Watch for">
                  <select
                    name="watchType"
                    defaultValue="RAPPORT_UP"
                    className={inputClass}
                  >
                    {Object.entries(WATCH_TYPES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Carer (rapport; checks: or anyone)">
                    <select
                      name="carerId"
                      defaultValue=""
                      className={inputClass}
                    >
                      <option value="">Anyone</option>
                      {carers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {fullName(c)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Package (rapport; open shifts: or any)">
                    <select
                      name="packageId"
                      defaultValue=""
                      className={inputClass}
                    >
                      <option value="">Any</option>
                      {packages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Hours before the start (open shifts)">
                    <input
                      name="hours"
                      type="number"
                      min={1}
                      max={168}
                      defaultValue={24}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Days before expiry (checks)">
                    <input
                      name="days"
                      type="number"
                      min={1}
                      max={120}
                      defaultValue={30}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <p className="text-[12px] text-faint">
                  Rapport is between a carer and a Package. A watch fires when
                  it moves {RAPPORT_STEP} points from where it is now. Every
                  watch fires once; you can watch again.
                </p>
              </ActionForm>
            </Details>
          </Card>
        </section>
      </div>
    </Page>
  );
}
