import Link from "next/link";

import { AskAssociate } from "@/components/assist/AskAssociate";
import { Card, cn, linkClass, Page, PageHeader, Tabs } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { roundsFor, type Round } from "@/lib/rounds";

import { toggleTask } from "./actions";
import { AddTask } from "./AddTask";

export const metadata = { title: "Rounds" };
export const dynamic = "force-dynamic";

const TYPE = {
  task: "Task",
  routine: "Routine",
  watch: "Close watch",
} as const;
const ICON = {
  task: "M5 12l4 4 10-10",
  routine: "M4 12a8 8 0 1 0 3-6.2M4 4v4h4",
  watch:
    "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
} as const;
const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function Row({ r }: { r: Round }) {
  const tone =
    r.state === "fired" || r.state === "overdue"
      ? "bad"
      : r.state === "done" || r.state === "paused"
        ? "muted"
        : "ink";
  return (
    <li className="flex items-start gap-3 py-3">
      {r.type === "task" ? (
        <form action={toggleTask}>
          <input type="hidden" name="id" value={r.id} />
          <input
            type="hidden"
            name="done"
            value={r.state === "done" ? "no" : "yes"}
          />
          <button
            aria-label={
              r.state === "done" ? `Reopen: ${r.title}` : `Done: ${r.title}`
            }
            className={cn(
              "mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border text-[12px]",
              r.state === "done"
                ? "border-ok bg-ok text-white"
                : "border-line hover:border-faint",
            )}
          >
            {r.state === "done" ? "✓" : ""}
          </button>
        </form>
      ) : (
        <span
          className={cn(
            "mt-0.5 flex h-5 w-5 items-center justify-center rounded-md",
            r.state === "fired"
              ? "bg-bad-soft text-bad"
              : "bg-subtle text-muted",
          )}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={ICON[r.type]} />
          </svg>
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-[14px]",
            r.state === "done"
              ? "text-muted line-through decoration-faint"
              : "text-ink",
          )}
        >
          {r.title}
        </p>
        <p
          className={cn(
            "text-[12px]",
            tone === "bad" ? "text-bad" : "text-muted",
          )}
        >
          {TYPE[r.type]} · {r.detail}
          {r.type === "routine" && r.when
            ? ` · next ${dateTime.format(r.when)}`
            : ""}
        </p>
      </div>
      {r.object ? (
        r.object.href ? (
          <Link
            href={r.object.href}
            className="max-w-[40%] shrink-0 truncate rounded-md bg-accent-soft px-2 py-0.5 text-[12px] text-accent hover:underline"
          >
            {r.object.label}
          </Link>
        ) : (
          <span className="max-w-[40%] shrink-0 truncate rounded-md bg-subtle px-2 py-0.5 text-[12px] text-muted">
            {r.object.label}
          </span>
        )
      ) : null}
    </li>
  );
}

function Section({
  title,
  rounds,
  empty,
}: {
  title: string;
  rounds: Round[];
  empty?: string;
}) {
  if (!rounds.length && !empty) return null;
  return (
    <section>
      <p className="mb-1 text-[12px] text-faint">{title}</p>
      {rounds.length ? (
        <ul className="divide-y divide-line">
          {rounds.map((r) => (
            <Row key={`${r.type}-${r.id}`} r={r} />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-[14px] text-muted">{empty}</p>
      )}
    </section>
  );
}

/** Rounds (D73): everything Associate is keeping on top of for you. */
export default async function RoundsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const user = await requireOffice();
  const type = (await searchParams).type;
  const all = await roundsFor(user);
  const rounds =
    type === "task" || type === "routine" || type === "watch"
      ? all.filter((r) => r.type === type)
      : all;
  const needs = rounds.filter(
    (r) => r.state === "fired" || r.state === "overdue",
  );
  const due = rounds.filter((r) => r.state === "due");
  const running = rounds.filter(
    (r) => r.state === "active" || r.state === "paused",
  );
  const done = rounds.filter((r) => r.state === "done");
  const count = (t: Round["type"]) =>
    all.filter((r) => r.type === t && r.state !== "done").length;
  const stat = (label: string, n: number, bad = false) => (
    <div className="rounded-2xl border border-line bg-card px-4 py-3">
      <p
        className={cn(
          "font-serif text-[26px] leading-none",
          bad && n ? "text-bad" : "text-ink",
        )}
      >
        {n}
      </p>
      <p className="mt-1 text-[12px] text-muted">{label}</p>
    </div>
  );

  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // ROUNDS"
        title="Rounds"
        intro="Everything Associate keeps on top of for you: tasks, routines and close watches on your shifts, Cases, carers and Packages. Ask Associate to add one, or add a task yourself."
        actions={
          <Link href="/persona/associate" className={linkClass}>
            Rules and full forms →
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat(
          "need you now",
          all.filter((r) => r.state === "fired" || r.state === "overdue")
            .length,
          true,
        )}
        {stat("tasks open", count("task"))}
        {stat("close watches", count("watch"))}
        {stat("routines", count("routine"))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <Tabs
            active={type ? `/persona/rounds?type=${type}` : "/persona/rounds"}
            tabs={[
              { href: "/persona/rounds", label: "All" },
              {
                href: "/persona/rounds?type=task",
                label: "Tasks",
                count: count("task"),
              },
              {
                href: "/persona/rounds?type=routine",
                label: "Routines",
                count: count("routine"),
              },
              {
                href: "/persona/rounds?type=watch",
                label: "Close watches",
                count: count("watch"),
              },
            ]}
          />
          <Card className="space-y-5">
            <Section title="Needs you now" rounds={needs} />
            <Section title="Due" rounds={due} />
            <Section title="Running" rounds={running} />
            <Section title="Done this week" rounds={done} />
            {!rounds.length ? (
              <p className="text-[14px] text-muted">
                Nothing on your Rounds yet. Ask Associate to keep an eye on
                something, or add a task.
              </p>
            ) : null}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <p className="mb-3 text-[15px] font-medium text-ink">
              Ask Associate
            </p>
            <AskAssociate
              context="Rounds"
              prompts={[
                "Set up a morning routine to check today's visits are covered",
                "Keep a close watch on visits that aren't checked in",
                "What's on my Rounds today, and what should I do first?",
              ]}
            />
          </Card>
          <Card>
            <p className="mb-3 text-[15px] font-medium text-ink">Add a task</p>
            <AddTask />
          </Card>
        </aside>
      </div>
    </Page>
  );
}
