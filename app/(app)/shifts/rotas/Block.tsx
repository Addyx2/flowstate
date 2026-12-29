import Link from "next/link";

import { cn } from "@/components/ui";
import { initials } from "@/lib/calendar";
import { fmtRange, fmtTime } from "@/lib/format";
import { londonDay } from "@/lib/time";

import { type CalShift, type Row, who } from "./data";
import { href, type View } from "./view";

type State = { label: string; box: string; dot: string };

const STATES = {
  clash: { label: "Clash", box: "border-bad/50 bg-bad-soft", dot: "bg-bad" },
  open: { label: "Open", box: "border-dashed border-warn/60 bg-warn-soft", dot: "bg-warn" },
  missed: { label: "Not checked in", box: "border-bad/50 bg-card", dot: "bg-bad" },
  now: { label: "Checked in", box: "border-ok/40 bg-ok-soft", dot: "bg-ok" },
  done: { label: "Completed", box: "border-line bg-subtle", dot: "bg-faint" },
  agency: { label: "Agency worker", box: "border-accent/40 bg-card", dot: "bg-accent" },
  booked: { label: "Booked", box: "border-transparent bg-accent-soft", dot: "bg-accent" },
} satisfies Record<string, State>;

export function stateOf(s: CalShift, clash: boolean, now = Date.now()): State {
  if (clash) return STATES.clash;
  if (s.status === "OPEN") return STATES.open;
  if (s.status === "COMPLETED") return STATES.done;
  if (s.checkInAt) return STATES.now;
  if (s.status === "SUPPLIED") return STATES.agency;
  if (s.startAt.getTime() + 15 * 60_000 < now) return STATES.missed;
  return STATES.booked;
}

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted">
      {Object.values(STATES).map((s) => (
        <li key={s.label} className="flex items-center gap-2">
          <span aria-hidden className={cn("flex h-3.5 w-5 items-center justify-center rounded border", s.box, s.box.includes("transparent") && "border-accent/20")}><span className={cn("size-1.5 rounded-full", s.dot)} /></span>
          {s.label}
        </li>
      ))}
    </ul>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-caption font-medium text-white", className)}>
      {initials(name)}
    </span>
  );
}

/** One shift on the calendar: its time, who's on it, where, and how it stands. */
export function Block({ shift: s, clash, row, v, open, className, style, compact = false }: { shift: CalShift; clash: boolean; row: Row; v: View; open: boolean; className?: string; style?: React.CSSProperties; compact?: boolean }) {
  const state = stateOf(s, clash);
  const person = who(s);
  const time = `${fmtTime(s.startAt)}–${fmtTime(s.endAt)}`;
  // The row already says who (or where), so the block leads with the other.
  const main = row.kind === "package" ? (person ?? "Nobody yet") : s.package.name;
  const second = row.kind === "agency" ? person : null;
  const full = [time, s.package.name, person ?? "nobody booked", s.jobRole?.name, state.label].filter(Boolean).join(", ");
  const movable = (s.status === "OPEN" || s.status === "BOOKED") && !s.checkInAt && s.endAt.getTime() > Date.now();
  const drag = movable
    ? {
        "data-shift": s.id,
        "data-label": `${s.package.name}, ${fmtRange(s.startAt, s.endAt)}`,
        "data-who": person ?? "",
        "data-date": londonDay(s.startAt),
        "data-start": fmtTime(s.startAt),
        "data-end": fmtTime(s.endAt),
      }
    : {};
  return (
    <Link
      {...drag}
      draggable={movable}
      href={href(v, { shift: s.id })}
      scroll={false}
      prefetch={false}
      title={full}
      style={style}
      className={cn("block overflow-hidden rounded-lg border px-2 py-2 text-left transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-accent", state.box, movable && "cursor-grab active:cursor-grabbing", open && "ring-2 ring-accent", className)}
    >
      <span className="flex items-center gap-2 whitespace-nowrap text-caption text-muted">
        <span className={cn("size-1.5 shrink-0 rounded-full", state.dot)} />
        {time}
      </span>
      <span className="mt-1 flex items-center gap-2">
        {row.kind === "package" && person && !compact ? <Avatar name={person} className="size-5 text-caption" /> : null}
        <span className={cn("truncate text-caption font-medium", row.kind === "package" && !person ? "text-warn" : "text-ink")}>{main}</span>
      </span>
      <span className="sr-only">{`${person ?? "nobody booked"}, ${state.label}`}</span>
      {second ? <span className="block truncate text-caption text-muted">{second}</span> : null}
      {!compact && (s.jobRole || state === STATES.clash || state === STATES.missed) ? (
        <span className="mt-1 block truncate text-caption text-muted">
          {state === STATES.clash || state === STATES.missed ? <span className="font-medium text-bad">{state.label}</span> : s.jobRole?.name}
        </span>
      ) : null}
    </Link>
  );
}

/** The "+" in a cell's corner: shows on pointing or tabbing to it, and in empty cells on a touch screen. */
export const addClass = (empty: boolean) =>
  cn(
    "absolute bottom-1 right-1 flex size-6 items-center justify-center rounded-full border border-line bg-card text-callout leading-none text-ink opacity-0 shadow-sm hover:border-faint focus:opacity-100 group-hover:opacity-100",
    empty ? "[@media(hover:none)]:size-8 [@media(hover:none)]:opacity-100" : "[@media(hover:none)]:hidden",
  );

export function RowHead({ row }: { row: Row }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {row.kind === "carer" ? <Avatar name={row.name} className="hidden sm:inline-flex" /> : null}
      <span className="min-w-0">
        <span className={cn("line-clamp-2 text-body font-medium", row.kind === "open" ? "text-warn" : "text-ink")}>
          {row.kind === "carer" || row.kind === "package" ? (
            <Link prefetch={false} href={row.kind === "carer" ? `/workforce/directory/${row.id}` : `/packages/${row.id}`} className="tap hover:text-accent">
              {row.name}
            </Link>
          ) : (
            row.name
          )}
        </span>
        <span className="block text-caption text-muted">{row.shifts.length ? `${row.shifts.length} shift${row.shifts.length === 1 ? "" : "s"} · ${Math.round(row.mins / 6) / 10}h` : row.kind === "open" ? "All covered" : "Nothing booked"}</span>
      </span>
    </span>
  );
}
