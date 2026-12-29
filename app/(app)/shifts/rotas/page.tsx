import Link from "next/link";

import { cn, inputClass, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { agencyBankHolidays } from "@/lib/integrations/bank-holidays";
import { addDays, londonDay, londonMonday, londonTime } from "@/lib/time";

import { Texts } from "../Texts";
import { Legend } from "./Block";
import { loadCalendar } from "./data";
import { Day } from "./Day";
import { Board } from "./Board";
import { AddPanel, ShiftPanel } from "./Panel";
import { Pattern } from "./Pattern";
import { dayLabel, href, type Params, readView } from "./view";
import { Week } from "./Week";

export const metadata = { title: "Rotas" };

function Switch({ label, options }: { label: string; options: { label: string; href: string; on: boolean }[] }) {
  return (
    <nav aria-label={label} className="inline-flex rounded-lg border border-line bg-card p-0.5">
      {options.map((o) => (
        <Link key={o.label} href={o.href} scroll={false} prefetch={false} aria-current={o.on ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-[13px] transition", o.on ? "bg-ink text-white" : "text-muted hover:text-ink")}>
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

const STEP = "rounded-lg border border-line bg-card px-3 py-1.5 text-[13px] text-ink transition hover:border-faint";

export default async function RotasPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireOffice();
  const sp = await searchParams;
  const v = readView(sp);
  const monday = londonMonday(londonTime(v.date, "12:00")!);
  const days = v.view === "day" ? [v.date] : Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const step = v.view === "day" ? 1 : 7;
  const [cal, holidays] = v.view === "pattern" ? [null, null] : await Promise.all([loadCalendar(user.agencyId, days, v), agencyBankHolidays(user.agencyId)]);
  const open = cal?.shifts.filter((s) => s.status === "OPEN").length ?? 0;
  const clashing = cal?.clash.size ?? 0;
  const range = v.view === "day" ? dayLabel(v.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : `${dayLabel(days[0]!, { day: "numeric", month: "short" })} – ${dayLabel(days[6]!, { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="mx-auto max-w-[1680px] px-4 py-8 md:px-8">
      <PageHeader eyebrow="SHIFTS // ROTAS" title="Rotas" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Switch
          label="View"
          options={(["week", "day", "pattern"] as const).map((x) => ({ label: { week: "Week", day: "Day", pattern: "Repeating week" }[x], href: href(v, { view: x }), on: v.view === x }))}
        />
        {cal ? <Switch label="Rows" options={(["carer", "package"] as const).map((x) => ({ label: { carer: "Carers", package: "Packages" }[x], href: href(v, { by: x, q: undefined }), on: v.by === x }))} /> : null}
        <form action="/shifts/rotas" className="flex w-full items-center gap-2 sm:w-auto">
          <input type="hidden" name="view" value={v.view} />
          <input type="hidden" name="by" value={v.by} />
          {cal ? <input key={v.date} type="date" name="date" defaultValue={v.date} aria-label="Go to date" className={cn(inputClass, "!w-[9.5rem] shrink-0 !py-1.5")} /> : null}
          <input key={`q${v.q}`} type="search" name="q" defaultValue={v.q} placeholder={cal && v.by === "carer" ? "Find a carer" : "Find a Package"} aria-label="Find" className={cn(inputClass, "min-w-0 flex-1 !py-1.5 sm:!w-40 sm:flex-none")} />
          <button className={STEP}>Go</button>
        </form>
      </div>
      {cal && holidays ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Link href={href(v, { date: addDays(v.date, -step) })} aria-label={`Previous ${v.view}`} className={STEP}>←</Link>
            <Link href={href(v, { date: londonDay() })} className={STEP}>Today</Link>
            <Link href={href(v, { date: addDays(v.date, step) })} aria-label={`Next ${v.view}`} className={STEP}>→</Link>
            <h2 className="font-serif text-[21px] max-sm:order-last max-sm:w-full sm:mx-2">{range}</h2>
            <p className="text-[13px] text-muted max-sm:order-last max-sm:-mt-2 max-sm:w-full">
              {cal.shifts.length} shift{cal.shifts.length === 1 ? "" : "s"}
              {open ? <span className="text-warn"> · {open} open</span> : null}
              {clashing ? <span className="text-bad"> · {clashing} clashing</span> : null}
            </p>
            <Link href={href(v, { add: v.view === "day" || days.includes(londonDay()) ? (v.view === "day" ? v.date : londonDay()) : days[0] })} scroll={false} className="ml-auto rounded-lg bg-ink px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-black">
              Add a shift
            </Link>
          </div>
          <Board by={v.by}>{v.view === "day" ? <Day cal={cal} day={v.date} v={v} openId={sp.shift} /> : <Week cal={cal} days={days} v={v} holidays={holidays.days} openId={sp.shift} />}</Board>
          <div className="mt-3">
            <Legend />
          </div>
        </>
      ) : (
        <Pattern agencyId={user.agencyId} v={v} sp={sp} />
      )}
      {cal ? <Texts demo={!!user.agency.demoForId} /> : null}
      {cal && sp.shift ? <ShiftPanel agencyId={user.agencyId} id={sp.shift} v={v} /> : null}
      {cal && !sp.shift && sp.add && londonTime(sp.add) ? <AddPanel agencyId={user.agencyId} day={sp.add} carerId={sp.carer} packageId={sp.package} v={v} /> : null}
    </div>
  );
}
