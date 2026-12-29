import { londonDay, londonTime } from "@/lib/time";

export type Params = Record<string, string | undefined>;

export interface View {
  view: "week" | "day" | "pattern";
  by: "carer" | "package";
  date: string;
  q: string;
}

export function readView(sp: Params): View {
  return {
    view: sp.view === "day" || sp.view === "pattern" ? sp.view : "week",
    by: sp.by === "package" ? "package" : "carer",
    date: sp.date && londonTime(sp.date) ? sp.date : londonDay(),
    q: (sp.q ?? "").trim().slice(0, 60),
  };
}

/** This calendar with something changed: another week, or a panel open. */
export function href(v: View, change: Params = {}): string {
  const p: Params = { view: v.view, by: v.by, date: v.date, q: v.q, ...change };
  const set = Object.entries(p).filter((e): e is [string, string] => Boolean(e[1]));
  return `/shifts/rotas?${new URLSearchParams(set)}`;
}

/** "2027-07-13" → "Tue 13 Jul" */
export const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
