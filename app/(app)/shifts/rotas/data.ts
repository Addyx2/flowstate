import type { Prisma } from "@prisma/client";

import { clashes, segment } from "@/lib/calendar";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import { addDays, londonTime } from "@/lib/time";

import type { View } from "./view";

const include = {
  package: { select: { id: true, name: true } },
  carer: { select: { id: true, firstName: true, lastName: true } },
  jobRole: { select: { name: true } },
  supplyRequests: { where: { status: { in: ["BOOKED", "DONE"] } }, select: { workerName: true, supplyAgency: { select: { name: true } } } },
} satisfies Prisma.ShiftInclude;

export type CalShift = Prisma.ShiftGetPayload<{ include: typeof include }>;

export interface Row {
  id: string;
  kind: "open" | "agency" | "carer" | "package";
  name: string;
  shifts: CalShift[];
  /** Days a carer has approved time off. */
  off: Set<string>;
  mins: number;
}

export interface Calendar {
  rows: Row[];
  shifts: CalShift[];
  clash: Map<string, CalShift[]>;
}

/** Who is on a shift, in a few words. */
export const who = (s: CalShift) =>
  s.carer ? fullName(s.carer) : s.supplyRequests[0] ? (s.supplyRequests[0].workerName ?? s.supplyRequests[0].supplyAgency.name) : null;

export async function loadCalendar(agencyId: string, days: string[], v: View): Promise<Calendar> {
  const from = londonTime(days[0]!)!;
  const to = londonTime(addDays(days.at(-1)!, 1))!;
  const [shifts, carers, packages, timeOff] = await Promise.all([
    prisma.shift.findMany({
      where: { agencyId, status: { not: "CANCELLED" }, startAt: { lt: to }, endAt: { gt: from } },
      include,
      orderBy: [{ startAt: "asc" }, { endAt: "asc" }],
    }),
    v.by === "carer" ? prisma.carer.findMany({ where: { agencyId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true } }) : [],
    v.by === "package" ? prisma.package.findMany({ where: { agencyId, active: true }, select: { id: true, name: true } }) : [],
    prisma.shiftRequest.findMany({ where: { agencyId, kind: "TIME_OFF", status: "APPROVED", startAt: { lt: to }, endAt: { gt: from } } }),
  ]);
  const clash = clashes(shifts);
  const row = (id: string, kind: Row["kind"], name: string, mine: CalShift[], off = new Set<string>()): Row => ({
    id,
    kind,
    name,
    shifts: mine,
    off,
    mins: days.reduce((sum, d) => sum + mine.reduce((n, s) => { const g = segment(d, s.startAt, s.endAt); return n + (g ? g.to - g.from : 0); }, 0), 0),
  });

  // Someone who has left, or a closed Package, still shows while they have shifts here.
  const names = new Map<string, string>(v.by === "carer" ? carers.map((c) => [c.id, fullName(c)]) : packages.map((p) => [p.id, p.name]));
  for (const s of shifts) {
    if (v.by === "carer" && s.carer) names.set(s.carer.id, fullName(s.carer));
    if (v.by === "package") names.set(s.package.id, s.package.name);
  }
  const people = [...names]
    .filter(([, name]) => name.toLowerCase().includes(v.q.toLowerCase()))
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id, name]) =>
      v.by === "carer"
        ? row(id, "carer", name, shifts.filter((s) => s.carerId === id), new Set(days.filter((d) => timeOff.some((t) => t.carerId === id && segment(d, t.startAt!, t.endAt!)))))
        : row(id, "package", name, shifts.filter((s) => s.packageId === id)),
    );
  if (v.by === "package") return { rows: people, shifts, clash };
  const agency = shifts.filter((s) => !s.carerId && s.status !== "OPEN");
  return {
    rows: [row("open", "open", "Open shifts", shifts.filter((s) => s.status === "OPEN")), ...(agency.length ? [row("agency", "agency", "Agency workers", agency)] : []), ...people],
    shifts,
    clash,
  };
}
