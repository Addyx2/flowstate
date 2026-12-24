import { prisma } from "./db";
import { fundingFor } from "./funding";
import { fmtRange, fullName } from "./format";
import { CATEGORY, caseRef, STAGE } from "./cases";
import { computeLayers } from "./qualifiers";

const DAY = 86_400_000;
/** A booked visit not checked in this long after its start counts as not checked in. */
export const MISSED_AFTER_MINS = 15;
/** A check-in this long after the start counts as late. */
export const LATE_AFTER_MINS = 10;

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items)
    map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
}

export interface CareItem {
  key: string;
  tone: "bad" | "warn";
  title: string;
  detail: string;
  href: string;
  /** What to ask Associate about this item. */
  ask: string;
}

/**
 * Today's care at a glance for Persona's home (D71): visits so far, what needs
 * a coordinator now (in the order care needs it), and what's coming up.
 * People and times only — never care records.
 */
export async function careToday(agencyId: string, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + DAY);
  const [visits, open, requests, layers] = await Promise.all([
    prisma.shift.findMany({
      where: {
        agencyId,
        startAt: { gte: start, lt: end },
        status: { in: ["BOOKED", "SUPPLIED", "COMPLETED"] },
      },
      include: { package: true, carer: true },
      orderBy: { startAt: "asc" },
    }),
    prisma.shift.findMany({
      where: {
        agencyId,
        status: "OPEN",
        startAt: { gte: now, lte: new Date(now.getTime() + 2 * DAY) },
      },
      include: { package: true },
      orderBy: { startAt: "asc" },
    }),
    prisma.shiftRequest.count({ where: { agencyId, status: "PENDING" } }),
    computeLayers(agencyId, now),
  ]);
  // Cases that need someone: just reported, or high severity and still open.
  const cases = await prisma.incident.findMany({
    where: {
      agencyId,
      OR: [
        { stage: "REPORTED" },
        { severity: "HIGH", stage: { not: "RESOLVED" } },
      ],
    },
    include: { package: { select: { name: true } } },
    orderBy: [{ severity: "desc" }, { occurredAt: "asc" }],
    take: 5,
  });

  const missed = visits.filter(
    (s) =>
      !s.checkInAt &&
      s.status === "BOOKED" &&
      s.startAt.getTime() + MISSED_AFTER_MINS * 60_000 < now.getTime(),
  );
  const late = visits.filter(
    (s) =>
      s.checkInAt &&
      s.checkInAt.getTime() - s.startAt.getTime() > LATE_AFTER_MINS * 60_000,
  );
  const done = visits.filter(
    (s) => s.checkOutAt || s.status === "COMPLETED",
  ).length;
  const underway = visits.filter(
    (s) => s.checkInAt && !s.checkOutAt && s.status !== "COMPLETED",
  ).length;
  const blocks = layers.flatMap((l) =>
    l.flags.filter((f) => f.severity === "block"),
  );
  const checks = layers.reduce(
    (n, l) => n + l.flags.filter((f) => f.severity !== "block").length,
    0,
  );

  const funded = await prisma.package.findMany({
    where: { agencyId, active: true, contracts: { some: {} } },
    select: { id: true, name: true },
    take: 50,
  });
  const unfunded = (
    await Promise.all(
      funded.map(async (p) => ({
        ...p,
        visits: (await fundingFor(agencyId, p.id, now)).unfundedVisits,
      })),
    )
  )
    .filter((u) => u.visits > 0)
    .slice(0, 5);
  const items: CareItem[] = [
    ...missed.map((s) => ({
      key: `missed-${s.id}`,
      tone: "bad" as const,
      title: `Not checked in · ${s.package.name}`,
      detail: `${fmtRange(s.startAt, s.endAt)} · ${s.carer ? fullName(s.carer) : "no carer"}`,
      href: `/shifts/${s.id}`,
      ask: `The ${fmtRange(s.startAt, s.endAt)} visit for ${s.package.name} (shiftId ${s.id}) isn't checked in. What should I do, and should I open an attendance case?`,
    })),
    ...late.map((s) => ({
      key: `late-${s.id}`,
      tone: "warn" as const,
      title: `${Math.round((s.checkInAt!.getTime() - s.startAt.getTime()) / 60_000)} min late · ${s.package.name}`,
      detail: `${fmtRange(s.startAt, s.endAt)} · ${s.carer ? fullName(s.carer) : ""}`,
      href: `/shifts/${s.id}`,
      ask: `${s.carer ? fullName(s.carer) : "The carer"} was late to ${s.package.name} today. Is there a pattern, and what would help?`,
    })),
    // The same Package at the same time is one row ("3 open shifts").
    ...[
      ...groupBy(
        open,
        (s) => `${s.packageId}:${fmtRange(s.startAt, s.endAt)}`,
      ).values(),
    ].map((group) => {
      const s = group[0];
      const n = group.length;
      return {
        key: `open-${s.id}`,
        tone: (s.startAt.getTime() - now.getTime() < DAY ? "bad" : "warn") as
          | "bad"
          | "warn",
        title: `${n > 1 ? `${n} open shifts` : "Open shift"} · ${s.package.name}`,
        detail: fmtRange(s.startAt, s.endAt),
        href: n > 1 ? "/shifts/open" : `/shifts/${s.id}`,
        ask: `Find cover for the ${n > 1 ? `${n} open shifts` : "open shift"} at ${s.package.name}, ${fmtRange(s.startAt, s.endAt)}.`,
      };
    }),
    ...cases.map((c) => ({
      key: `case-${c.id}`,
      tone: (c.severity === "HIGH" ? "bad" : "warn") as "bad" | "warn",
      title: `${caseRef(c.number)} · ${c.title}`,
      detail: `${CATEGORY[c.category].label} case · ${STAGE[c.stage].label.toLowerCase()}${c.package ? ` · ${c.package.name}` : ""}`,
      href: `/cases/${c.id}`,
      ask: `What should I do next on case ${caseRef(c.number)} (caseId ${c.id})?`,
    })),
    ...blocks.slice(0, 5).map((f) => ({
      key: `block-${f.id}`,
      tone: "bad" as const,
      title: f.subject,
      detail: f.reason,
      href: f.href,
      ask: `${f.subject}: ${f.reason}. Which shifts does this affect, and what should I do?`,
    })),
    // Visits beyond what's commissioned this week, with no payer to cover them (D75).
    ...unfunded.map((u) => ({
      key: `unfunded-${u.id}`,
      tone: "warn" as const,
      title: `Beyond commissioned hours · ${u.name}`,
      detail: `${u.visits} visit${u.visits === 1 ? "" : "s"} this week no payer covers`,
      href: `/packages/${u.id}`,
      ask: `${u.name} (packageId ${u.id}) has ${u.visits} visit${u.visits === 1 ? "" : "s"} this week beyond the hours commissioned, with no payer to cover them. What are my options?`,
    })),
  ];

  return {
    visits: {
      total: visits.length,
      done,
      underway,
      missed: missed.length,
      late: late.length,
    },
    open: open.length,
    requests,
    blocks: blocks.length,
    checks,
    items,
  };
}

export type CareToday = Awaited<ReturnType<typeof careToday>>;
