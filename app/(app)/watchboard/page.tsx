import Link from "next/link";

import { HBars, Hairlines, Legend, PairedBars, Stat } from "@/components/charts";
import { LayerCards } from "@/components/LayerCards";
import { Badge, buttonClass, Card, cn, linkClass, Page, smallButtonClass } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtRange, fmtTime, fullName, hoursBetween, startOfWeek } from "@/lib/format";
import { computeLayers } from "@/lib/qualifiers";
import { inboxCount, inboxFor } from "@/lib/inbox";
import { daySummary, setupSteps } from "@/lib/setup";
import { AskAssistButton } from "@/components/assist/AssistPanel";
import { NoteSlider } from "@/components/notes";
import { notesFor } from "@/lib/notes";

export const metadata = { title: "Watchboard" };
export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export default async function WatchboardPage() {
  const user = await requireOffice();
  const a = user.agencyId;
  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const monday = startOfWeek(now);
  const from28 = new Date(today.getTime() - 27 * DAY);
  const from56 = new Date(today.getTime() - 55 * DAY);
  const recentNotes = await notesFor(user, "all", 8);

  const [inbox, waiting, steps] = await Promise.all([inboxFor(user, 3), inboxCount(user), setupSteps(user)]);
  const left = steps.filter((x) => !x.done);
  const [todayShifts, week, recent, signals, openSoon, requests, layers] = await Promise.all([
    prisma.shift.findMany({ where: { agencyId: a, startAt: { gte: today, lt: new Date(today.getTime() + DAY) }, status: { in: ["BOOKED", "SUPPLIED", "COMPLETED"] } }, include: { package: true, carer: true }, orderBy: { startAt: "asc" } }),
    prisma.shift.findMany({ where: { agencyId: a, startAt: { gte: monday, lt: new Date(monday.getTime() + 7 * DAY) }, status: { not: "CANCELLED" } }, include: { package: true } }),
    prisma.shift.findMany({ where: { agencyId: a, status: "COMPLETED", startAt: { gte: from28, lt: new Date(today.getTime() + DAY) } }, select: { startAt: true } }),
    prisma.signal.findMany({ where: { agencyId: a, kind: { in: ["ON_TIME", "LATE"] }, at: { gte: from56 } }, select: { kind: true, at: true } }),
    prisma.shift.findMany({ where: { agencyId: a, status: "OPEN", startAt: { gte: now, lte: new Date(now.getTime() + 48 * 3_600_000) } }, include: { package: true }, orderBy: { startAt: "asc" } }),
    prisma.shiftRequest.count({ where: { agencyId: a, status: "PENDING" } }),
    computeLayers(a, now),
  ]);

  // On-time rate: last 28 days vs the 28 before.
  const inWindow = (d: Date, start: Date, end: Date) => d >= start && d < end;
  const thisOnTime = signals.filter((s) => s.kind === "ON_TIME" && inWindow(s.at, from28, now)).length;
  const thisTimed = signals.filter((s) => inWindow(s.at, from28, now)).length;
  const prevOnTime = signals.filter((s) => s.kind === "ON_TIME" && inWindow(s.at, from56, from28)).length;
  const prevTimed = signals.filter((s) => inWindow(s.at, from56, from28)).length;
  const rate = pct(thisOnTime, thisTimed);
  const rateDelta = prevTimed ? rate - pct(prevOnTime, prevTimed) : null;

  // Visits completed per day, last 28 days.
  const perDay = Array.from({ length: 28 }, (_, i) => {
    const start = from28.getTime() + i * DAY;
    return recent.filter((s) => s.startAt.getTime() >= start && s.startAt.getTime() < start + DAY).length;
  });
  const dayLabels = [0, 7, 14, 21, 27].map((i) => ({ index: i, text: i === 27 ? "Today" : new Date(from28.getTime() + i * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) }));

  // This week: booked vs open, per day.
  const weekGroups = DAYS.map((label, i) => {
    const start = monday.getTime() + i * DAY;
    const day = week.filter((s) => s.startAt.getTime() >= start && s.startAt.getTime() < start + DAY);
    const isToday = start <= now.getTime() && now.getTime() < start + DAY;
    // A later day with nothing on it hasn't been generated from the rotas yet.
    const notYet = start > now.getTime() && day.length === 0;
    return { label: isToday ? "Today" : label, a: day.filter((s) => s.status !== "OPEN").length, b: day.filter((s) => s.status === "OPEN").length, highlight: isToday, placeholder: notYet };
  });
  const openThisWeek = weekGroups.reduce((n, g) => n + g.b, 0);
  const coveredThisWeek = weekGroups.reduce((n, g) => n + g.a, 0);

  // Hours by Package this week.
  const hours = new Map<string, number>();
  for (const s of week.filter((s) => s.status !== "OPEN")) hours.set(s.package.name, (hours.get(s.package.name) ?? 0) + hoursBetween(s.startAt, s.endAt));
  const hourRows = [...hours.entries()].map(([label, value]) => ({ label, value: Math.round(value * 10) / 10 })).sort((x, y) => y.value - x.value);

  const missed = todayShifts.filter((s) => !s.checkInAt && s.status === "BOOKED" && s.startAt.getTime() + 15 * 60_000 < now.getTime());
  const late = todayShifts.filter((s) => s.checkInAt && s.checkInAt.getTime() - s.startAt.getTime() > 10 * 60_000);
  const flags = layers.reduce((n, l) => n + l.flags.length, 0);
  const blocking = layers.reduce((n, l) => n + l.flags.filter((f) => f.severity === "block").length, 0);

  return (
    <Page>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-title1">{user.agency.name}&rsquo;s Watchboard</h1>
          <p className="mt-1 text-callout text-muted">{daySummary({ visits: todayShifts.length, open: openSoon.length, inbox: waiting, stepsLeft: left.length })}</p>
        </div>
        <div className="flex gap-2">
          <AskAssistButton className={buttonClass} />
        </div>
      </header>

      {left.length ? (
        <Card className="mb-3">
          <h2 className="mb-3 text-callout font-medium">Finish setting up</h2>
          <ul className="space-y-2 text-body">
            {steps.map((x) => (
              <li key={x.key} className="flex items-center gap-3">
                <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-caption ${x.done ? "border-ok bg-ok text-white" : "border-faint"}`}>
                  {x.done ? "✓" : ""}
                </span>
                {x.done ? (
                  <span className="text-muted">
                    {x.title}
                    <span className="sr-only"> (done)</span>
                  </span>
                ) : (
                  <Link href={x.href} className={linkClass}>
                    {x.title}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {waiting ? (
        <Card className="mb-3">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-callout font-medium">Inbox</h2>
            <Link href="/watchboard/inbox" className={cn(linkClass, "text-body")}>
              {waiting > inbox.length ? `See all ${waiting}` : "Open inbox"}
            </Link>
          </div>
          <ul className="space-y-2 text-body">
            {inbox.map((i) => (
              <li key={i.id} className="flex items-start gap-3">
                {i.urgent ? <Badge tone="bad">Urgent</Badge> : null}
                <Link href="/watchboard/inbox" className="tap min-w-0 hover:underline">
                  {i.title}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Link href="#qualifiers" className="mb-6 flex items-center gap-3 rounded-2xl border border-line bg-card px-6 py-4 text-body text-ink hover:border-faint">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-ink font-serif text-body text-white">F</span>
        {flags ? (
          <span>
            The Aultrum Layers have flagged {flags} thing{flags === 1 ? "" : "s"} to look at{blocking ? `, ${blocking} blocking a booking` : ""}.
          </span>
        ) : (
          <span>Nothing flagged across the Aultrum Layers.</span>
        )}
      </Link>

      <div className="grid gap-6 lg:grid-cols-[5fr_7fr]">
        <Card className="flex flex-col gap-6">
          <div className="flex items-start justify-between gap-3">
            <Stat value={`${rate}%`} label="Visits started on time, last 28 days" delta={rateDelta === null ? null : rateDelta === 0 ? "No change" : `${rateDelta > 0 ? "↑" : "↓"} ${Math.abs(rateDelta)} pts`} deltaGood={(rateDelta ?? 0) >= 0} />
            <span className="rounded-lg border border-line px-3 py-1 text-caption text-muted">28 days</span>
          </div>
          <Hairlines values={perDay} labels={dayLabels} highlight={27} />
          <Legend items={[{ label: "Visits completed per day", tone: "bar" }]} />
        </Card>

        <Card className="flex flex-col gap-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-callout font-medium">This week&rsquo;s cover</h2>
              <p className="mt-1 text-body text-muted">
                {coveredThisWeek} shifts covered, {openThisWeek} still open
              </p>
            </div>
            <Link href="/shifts/open" className={smallButtonClass}>
              Fill open shifts
            </Link>
          </div>
          <PairedBars groups={weekGroups} aLabel="Covered" bLabel="Open" />
          <Legend
            items={[
              { label: "Covered", tone: "bar" },
              { label: "Open — needs attention", tone: "attention" },
              ...(weekGroups.some((g) => g.placeholder) ? [{ label: "Not generated from rotas yet", tone: "placeholder" as const }] : []),
            ]}
          />
        </Card>
      </div>

      <NoteSlider notes={recentNotes} viewerId={user.id} />

      <section id="qualifiers" className="mt-8 scroll-mt-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-callout font-medium">Qualifiers</h2>
          <span className="text-body text-muted">Every carer, Package and shift has its own Qualifiers tab</span>
        </div>
        <LayerCards layers={layers} />
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <Card>
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="text-callout font-medium">Today</h2>
            <span className="text-body text-muted">
              {todayShifts.filter((s) => s.checkInAt).length} of {todayShifts.length} checked in
            </span>
          </div>
          {missed.length + late.length === 0 ? <p className="text-body text-ok">Every visit so far started on time.</p> : null}
          <ul className="space-y-3 text-body">
            {missed.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-2">
                <span>
                  {s.package.name} · {fmtTime(s.startAt)}
                  <span className="block text-caption text-muted">{s.carer ? fullName(s.carer) : s.status === "SUPPLIED" ? "Agency worker" : "—"}</span>
                </span>
                <Badge tone="bad">Not checked in</Badge>
              </li>
            ))}
            {late.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-2">
                <span>
                  {s.package.name} · {fmtTime(s.startAt)}
                  <span className="block text-caption text-muted">{s.carer ? fullName(s.carer) : s.status === "SUPPLIED" ? "Agency worker" : "—"}</span>
                </span>
                <Badge tone="warn">{`${Math.round((s.checkInAt!.getTime() - s.startAt.getTime()) / 60_000)} min late`}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="text-callout font-medium">Open in the next 48 hours</h2>
            {requests ? (
              <Link href="/shifts/requests" className={cn(linkClass, "text-body")}>
                {requests} request{requests === 1 ? "" : "s"}
              </Link>
            ) : null}
          </div>
          {openSoon.length === 0 ? <p className="text-body text-ok">Nothing open.</p> : null}
          <ul className="space-y-3 text-body">
            {openSoon.slice(0, 6).map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-2">
                <span>
                  {s.package.name}
                  <span className="block text-caption text-muted">{fmtRange(s.startAt, s.endAt)}</span>
                </span>
                <Link href="/shifts/open" className={cn(linkClass, "text-body")}>
                  Fill
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="mb-6">
            <h2 className="text-callout font-medium">Hours by Package</h2>
            <p className="mt-1 text-body text-muted">Covered this week</p>
          </div>
          {hourRows.length ? <HBars rows={hourRows} suffix=" h" /> : <p className="text-body text-muted">No hours yet this week.</p>}
        </Card>
      </div>
    </Page>
  );
}
