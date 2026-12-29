import { cn } from "@/components/ui";
import { lanes, minutes, segment } from "@/lib/calendar";
import { fmtTime } from "@/lib/format";
import { londonDay } from "@/lib/time";

import { Block, RowHead } from "./Block";
import type { Calendar } from "./data";
import type { View } from "./view";

const HOUR = 104;
const LANE = 50;
const HEAD = "sticky left-0 w-[116px] shrink-0 border-r border-line bg-card px-2 py-2 sm:w-[190px] sm:px-3";

/** One day along a clock: rows down the side, hours across the top. */
export function Day({ cal, day, v, openId }: { cal: Calendar; day: string; v: View; openId?: string }) {
  const segs = new Map(cal.shifts.flatMap((s) => { const g = segment(day, s.startAt, s.endAt); return g ? [[s.id, g] as const] : []; }));
  const all = [...segs.values()];
  // 6am to 10pm, or wider when something runs outside it.
  const first = Math.floor(Math.min(360, ...all.map((g) => g.from)) / 60);
  const last = Math.ceil(Math.max(1320, ...all.map((g) => g.to)) / 60);
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const x = (mins: number) => ((mins - first * 60) / 60) * HOUR;
  const width = hours.length * HOUR;
  const now = day === londonDay() ? minutes(fmtTime(new Date())) : null;
  const showNow = now !== null && now >= first * 60 && now <= last * 60;
  return (
    <div className="max-h-[calc(100vh-8rem)] overflow-auto rounded-2xl border border-line bg-card" tabIndex={0} role="region" aria-label="Day timeline">
      <div className="min-w-full" style={{ width: `calc(190px + ${width}px)` }}>
        <div className="sticky top-0 z-20 flex border-b border-line bg-card">
          <div className={cn(HEAD, "z-30 text-caption text-muted")}>{v.by === "carer" ? "Carer" : "Package"}</div>
          <div className="relative h-9" style={{ width }}>
            {hours.map((h) => (
              <span key={h} className="absolute top-2 pl-2 text-caption text-muted" style={{ left: x(h * 60) }}>
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
            {showNow ? <span className="absolute bottom-0 z-10 -translate-x-1/2 rounded bg-bad px-1 text-caption text-white" style={{ left: x(now) }}>now</span> : null}
          </div>
        </div>
        {cal.rows.map((r) => {
          const mine = r.shifts.filter((s) => segs.has(s.id));
          const { lane, count } = lanes(mine.map((s) => ({ id: s.id, ...segs.get(s.id)! })));
          return (
            <div key={r.id} className="flex border-b border-divider last:border-b-0">
              <div className={cn(HEAD, "z-10")}>
                <RowHead row={r} />
              </div>
              <div
                {...(r.kind === "agency" ? {} : { "data-row": r.id, "data-row-name": r.name, "data-day": day, "data-hour": HOUR })}
                className={cn("relative", r.off.has(day) && "calendar-off")}
                style={{ width, minHeight: count * LANE + 8, backgroundImage: r.off.has(day) ? undefined : `repeating-linear-gradient(to right, var(--color-divider) 0 1px, transparent 1px ${HOUR}px)` }}
              >
                {r.off.has(day) ? <span className="absolute left-2 top-2 text-caption text-muted">Time off</span> : null}
                {mine.map((s) => {
                  const g = segs.get(s.id)!;
                  return (
                    <Block
                      key={s.id}
                      shift={s}
                      clash={cal.clash.has(s.id)}
                      row={r}
                      v={v}
                      open={openId === s.id}
                      compact
                      className={cn("absolute", g.before && "rounded-l-none", g.after && "rounded-r-none")}
                      style={{ left: x(g.from) + 1, width: Math.max(((g.to - g.from) / 60) * HOUR - 2, 22), top: 4 + lane.get(s.id)! * LANE, height: LANE - 4 }}
                    />
                  );
                })}
                {showNow ? <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-bad" style={{ left: x(now) }} /> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
