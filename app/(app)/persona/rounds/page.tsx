import Link from "next/link";

import { Card, cn, Details, Page, PageHeader, Tabs } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import {
  comingUp,
  historyFor,
  ROUND_KINDS,
  type HistoryEntry,
  type RoundKind,
} from "@/lib/rounds";

import { toggleTask } from "./actions";
import { AddTask } from "./AddTask";

export const metadata = { title: "Rounds" };
export const dynamic = "force-dynamic";

const ICON: Record<RoundKind, string> = {
  CHANGE: "M5 12l4 4 10-10",
  ROUTINE: "M4 12a8 8 0 1 0 3-6.2M4 4v4h4",
  WATCH:
    "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  TASK: "M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11",
};
const TONE: Record<RoundKind, string> = {
  CHANGE: "bg-ok-soft text-ok",
  ROUTINE: "bg-accent-soft text-accent",
  WATCH: "bg-warn-soft text-warn",
  TASK: "bg-subtle text-muted",
};
const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "2-digit",
  minute: "2-digit",
});
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const dayName = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function dayLabel(d: Date, now: Date) {
  const k = dayKey.format(d);
  if (k === dayKey.format(now)) return "Today";
  if (k === dayKey.format(new Date(now.getTime() - 86_400_000)))
    return "Yesterday";
  return dayName.format(d);
}

function Entry({ e }: { e: HistoryEntry }) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      <span
        className={cn(
          "relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-card",
          e.ok ? TONE[e.kind] : "bg-bad-soft text-bad",
        )}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={ICON[e.kind]} />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="text-[15px] font-medium text-ink">{e.title}</p>
          {e.object ? (
            e.object.href ? (
              <Link
                href={e.object.href}
                className="rounded-md bg-accent-soft px-1.5 py-px text-[12px] text-accent hover:underline"
              >
                {e.object.label}
              </Link>
            ) : (
              <span className="rounded-md bg-subtle px-1.5 py-px text-[12px] text-muted">
                {e.object.label}
              </span>
            )
          ) : null}
        </div>
        <p className="text-[13px] text-muted">
          {time.format(e.at)} ·{" "}
          {e.ok ? ROUND_KINDS[e.kind] : `${ROUND_KINDS[e.kind]}: didn't finish`}
        </p>
        {e.detail && e.detail !== e.title ? (
          <p className="mt-1 line-clamp-3 whitespace-pre-line text-[14px] text-ink/85">
            {e.detail}
          </p>
        ) : null}
        {e.chatHref ? (
          <Link
            href={e.chatHref}
            className="mt-1 inline-block text-[13px] text-accent hover:underline"
          >
            Open the conversation →
          </Link>
        ) : null}
      </div>
    </li>
  );
}

const FILTERS: { key: string; label: string; kind?: RoundKind }[] = [
  { key: "", label: "All" },
  { key: "change", label: "Changes", kind: "CHANGE" },
  { key: "routine", label: "Routine runs", kind: "ROUTINE" },
  { key: "watch", label: "Watches", kind: "WATCH" },
  { key: "task", label: "Tasks", kind: "TASK" },
];

/** Rounds (D74): the history of what Associate has done for you. */
export default async function RoundsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const user = await requireOffice();
  const now = new Date();
  const type = (await searchParams).type ?? "";
  const filter = FILTERS.find((f) => f.key === type) ?? FILTERS[0]!;
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const [entries, week, upcoming] = await Promise.all([
    historyFor(user, { kind: filter.kind, take: 150 }),
    historyFor(user, { since: weekAgo, take: 500 }),
    comingUp(user, now),
  ]);
  const count = (k: RoundKind, one: string, many: string) => {
    const n = week.filter((e) => e.kind === k).length;
    return n ? `${n} ${n === 1 ? one : many}` : null;
  };
  const thisWeek = [
    count("CHANGE", "change", "changes"),
    count("ROUTINE", "routine run", "routine runs"),
    count("WATCH", "watch came true", "watches came true"),
    count("TASK", "task done", "tasks done"),
  ]
    .filter(Boolean)
    .join(", ");

  const days: { label: string; items: HistoryEntry[] }[] = [];
  for (const e of entries) {
    const label = dayLabel(e.at, now);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(e);
    else days.push({ label, items: [e] });
  }
  // A watch that came true is already in the history, so it isn't also coming up.
  const open = upcoming.filter((u) => !["done", "fired"].includes(u.state));
  const tasks = open.filter((u) => u.type === "task");
  const scheduled = open.filter((u) => u.type !== "task").slice(0, 6);

  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // ROUNDS"
        title="Rounds"
        intro={`What Associate has done for you.${week.length ? ` This week: ${thisWeek}.` : ""}`}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <Tabs
            active={
              filter.key
                ? `/persona/rounds?type=${filter.key}`
                : "/persona/rounds"
            }
            tabs={FILTERS.map((f) => ({
              href: f.key ? `/persona/rounds?type=${f.key}` : "/persona/rounds",
              label: f.label,
            }))}
          />
          <Card>
            {days.length ? (
              <div className="space-y-7">
                {days.map((d) => (
                  <section key={d.label}>
                    <h2 className="mb-3 text-[13px] font-medium text-muted">
                      {d.label}
                    </h2>
                    <ol className="relative before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-line">
                      {d.items.map((e) => (
                        <Entry key={e.id} e={e} />
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-muted">
                Nothing here yet. When Associate makes a change you confirm,
                runs a routine, or a close watch comes true, it&rsquo;s recorded
                here.
              </p>
            )}
          </Card>
        </div>

        <aside className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="mb-1 text-[15px] font-medium text-ink">
              Your tasks
            </h2>
            {tasks.length ? (
              <ul className="divide-y divide-line">
                {tasks.map((u) => (
                  <li key={u.id} className="flex items-start gap-3 py-2.5">
                    <form action={toggleTask} className="flex">
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="done" value="yes" />
                      <button
                        aria-label={`Mark done: ${u.title}`}
                        title="Mark done"
                        className="group -m-2 flex h-9 w-9 items-center justify-center"
                      >
                        <span className="flex h-[18px] w-[18px] items-center justify-center rounded border border-faint text-[11px] text-transparent group-hover:border-ink group-hover:text-ink">
                          ✓
                        </span>
                      </button>
                    </form>
                    <div className="min-w-0">
                      <p className="text-[14px] text-ink">{u.title}</p>
                      <p className="text-[13px] text-muted">
                        <span
                          className={cn(
                            u.state === "overdue" && "font-medium text-bad",
                          )}
                        >
                          {u.detail}
                        </span>
                        {u.object ? ` · ${u.object.label}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-1 text-[14px] text-muted">No tasks to do.</p>
            )}
            <div className="mt-2">
              <Details summary="Add a task">
                <AddTask />
              </Details>
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 text-[15px] font-medium text-ink">
              Running for you
            </h2>
            {scheduled.length ? (
              <ul className="divide-y divide-line">
                {scheduled.map((u) => (
                  <li key={`${u.type}-${u.id}`} className="py-2.5">
                    <p className="text-[14px] text-ink">{u.title}</p>
                    <p className="text-[13px] text-muted">
                      {u.type === "routine" && u.when && u.state !== "paused"
                        ? `Next run ${when.format(u.when)}`
                        : u.detail}
                      {u.object ? ` · ${u.object.label}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-1 text-[14px] text-muted">
                No routines or watches yet.
              </p>
            )}
            <Link
              href="/persona/associate"
              className="mt-2 inline-block text-[14px] text-accent hover:underline"
            >
              Routines and watches →
            </Link>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
