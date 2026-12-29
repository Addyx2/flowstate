import Link from "next/link";

import { cn } from "@/components/ui";
import { londonDay } from "@/lib/time";

import { addClass, Block, RowHead } from "./Block";
import type { Calendar, Row } from "./data";
import { dayLabel, href, type View } from "./view";

const HEAD = "sticky left-0 z-10 bg-card border-r border-line px-2 py-2 sm:px-3";

export function Week({ cal, days, v, holidays, openId }: { cal: Calendar; days: string[]; v: View; holidays: Map<string, string>; openId?: string }) {
  const today = londonDay();
  // A shift shows once, on the day it starts (or Monday, if it began before this week).
  const on = (list: Row["shifts"], day: string) => list.filter((s) => { const d = londonDay(s.startAt); return d === day || (day === days[0] && d < day); });
  return (
    <div className="max-h-[calc(100vh-8rem)] overflow-auto rounded-2xl border border-line bg-card" tabIndex={0} role="region" aria-label="Week calendar">
      <table className="w-full min-w-[980px] table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-30 w-[116px] border-b border-r border-line bg-card px-3 py-2 text-left text-[12px] font-normal text-muted sm:w-[190px]">{v.by === "carer" ? "Carer" : "Package"}</th>
            {days.map((d) => {
              const list = on(cal.shifts, d);
              const open = list.filter((s) => s.status === "OPEN").length;
              return (
                <th key={d} scope="col" className={cn("sticky top-0 z-20 border-b border-line px-2 py-2 text-left align-top font-normal", d === today ? "bg-accent-soft" : "bg-card")}>
                  <Link prefetch={false} href={href(v, { view: "day", date: d })} className="block hover:text-accent" title="Open this day">
                    <span className="text-[12px] text-muted">{dayLabel(d, { weekday: "short" })}{d === today ? " · today" : ""}</span>
                    <span className="block font-serif text-[20px] leading-tight">{dayLabel(d, { day: "numeric" })}</span>
                    <span className="block text-[11px] text-muted">
                      {list.length} shift{list.length === 1 ? "" : "s"}
                      {open ? <span className="text-warn"> · {open} open</span> : null}
                    </span>
                    {holidays.get(d) ? <span className="block truncate text-[11px] text-accent">{holidays.get(d)}</span> : null}
                  </Link>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {cal.rows.map((r) => (
            <tr key={r.id}>
              <th scope="row" className={cn(HEAD, "border-b border-b-divider text-left align-top font-normal")}>
                <RowHead row={r} />
              </th>
              {days.map((d) => (
                <td key={d} {...(r.kind === "agency" ? {} : { "data-row": r.id, "data-row-name": r.name, "data-day": d })} className={cn("group relative h-[56px] border-b border-r border-divider p-1 align-top last:border-r-0", d === today && "bg-accent-soft/30", r.off.has(d) && "calendar-off")}>
                  <div className="space-y-1">
                    {r.off.has(d) ? <span className="block px-1 text-[11px] text-muted">Time off</span> : null}
                    {on(r.shifts, d).map((s) => (
                      <Block key={s.id} shift={s} clash={cal.clash.has(s.id)} row={r} v={v} open={openId === s.id} />
                    ))}
                    {r.kind !== "agency" ? (
                      <Link
                        prefetch={false}
                        scroll={false}
                        href={href(v, { add: d, [r.kind === "package" ? "package" : "carer"]: r.kind === "open" ? undefined : r.id })}
                        aria-label={`Add a shift, ${r.kind === "open" ? "left open" : r.name}, ${dayLabel(d)}`}
                        className={addClass(!on(r.shifts, d).length)}
                      >
                        +
                      </Link>
                    ) : null}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
