// A whole job in one go (D94): a carer can't work, or shifts are open, and
// every visit needs someone. This works out who, visit by visit, counting what
// the plan itself has already given each carer. It uses the same suggestions
// as everywhere else (lib/shifts.ts) and saves nothing: a person approves the
// plan, and cover_shifts (lib/actions/cover.ts) does it.
import { prisma } from "./db";
import { fmtRange, fullName } from "./format";
import { sendToInbox } from "./inbox";
import { problemFor } from "./shift-texts";
import { suggestCarers, type PlannedShift } from "./shifts";
import { addDays, londonDay, londonTime } from "./time";

export const MAX_PLAN = 30;
export const MAX_DAYS = 31;

export interface Option {
  carerId: string;
  name: string;
  why: string[];
}
export interface PlanStep {
  shiftId: string;
  when: string;
  package: string;
  /** Who it goes to. Null: nobody is clear, so it's left open. */
  pick: Option | null;
  /** Others who were clear, best first. */
  others: Option[];
  /** Why nobody can, when nobody can: the commonest reasons. */
  stuck: string[];
}
export interface CoverPlan {
  away: { carerId: string; name: string; from: string; to: string } | null;
  steps: PlanStep[];
  /** More visits than one plan holds. */
  more: number;
}

type Target = { id: string; packageId: string; startAt: Date; endAt: Date; package: { name: string; lat: number | null; lng: number | null } };

async function plan(agencyId: string, shifts: Target[], without: string[], now: Date): Promise<PlanStep[]> {
  const taken: PlannedShift[] = [];
  const steps: PlanStep[] = [];
  // Soonest first: those have the least time to put right.
  for (const s of [...shifts].sort((a, b) => +a.startAt - +b.startAt)) {
    const all = await suggestCarers(agencyId, s.id, now, { taken, without });
    const clear = all.filter((x) => !x.blockers.length).map((x) => ({ carerId: x.carerId, name: x.name, why: x.reasons }));
    const pick = clear[0] ?? null;
    if (pick) taken.push({ id: s.id, carerId: pick.carerId, packageId: s.packageId, startAt: s.startAt, endAt: s.endAt, package: s.package });
    const tally = new Map<string, number>();
    if (!pick) for (const x of all) for (const b of x.blockers) tally.set(b, (tally.get(b) ?? 0) + 1);
    steps.push({
      shiftId: s.id,
      when: fmtRange(s.startAt, s.endAt),
      package: s.package.name,
      pick,
      others: clear.slice(1, 4),
      stuck: [...tally].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([why, n]) => `${why} (${n})`),
    });
  }
  return steps;
}

/** From the start of one UK day to the end of another. */
export function awayRange(from: string, to: string): { startAt: Date; endAt: Date } | null {
  const startAt = londonTime(from);
  const endAt = londonTime(addDays(to, 1));
  if (!startAt || !endAt || endAt <= startAt) return null;
  return +endAt - +startAt > (MAX_DAYS + 1) * 86_400_000 ? null : { startAt, endAt };
}

const include = { package: { select: { name: true, lat: true, lng: true } } } as const;

/** Every visit a carer has in those days, and who could take each. Null if the carer or dates aren't right. */
export async function planAway(agencyId: string, carerId: string, from: string, to: string, now = new Date()): Promise<CoverPlan | null> {
  const range = awayRange(from, to);
  const carer = await prisma.carer.findFirst({ where: { id: carerId, agencyId } });
  if (!range || !carer) return null;
  const shifts = await prisma.shift.findMany({
    where: { agencyId, carerId, status: "BOOKED", checkInAt: null, startAt: { lt: range.endAt }, endAt: { gt: range.startAt > now ? range.startAt : now } },
    include,
    orderBy: { startAt: "asc" },
  });
  return { away: { carerId, name: fullName(carer), from, to }, steps: await plan(agencyId, shifts.slice(0, MAX_PLAN), [carerId], now), more: Math.max(0, shifts.length - MAX_PLAN) };
}

/** The same for shifts nobody is booked on in the next few days. */
export async function planOpen(agencyId: string, days = 2, now = new Date()): Promise<CoverPlan> {
  const shifts = await prisma.shift.findMany({
    where: { agencyId, status: "OPEN", startAt: { gte: now, lte: new Date(+now + days * 86_400_000) } },
    include,
    orderBy: { startAt: "asc" },
  });
  return { away: null, steps: await plan(agencyId, shifts.slice(0, MAX_PLAN), [], now), more: Math.max(0, shifts.length - MAX_PLAN) };
}

/** Once each morning: if visits in the next two days have nobody, a plan is ready in the inbox. */
export async function offerCoverPlans(now = new Date(), limit = 10): Promise<number> {
  const day = londonDay(now);
  if (now < londonTime(day, "06:00")!) return 0;
  const key = `cover-plan:${day}`;
  const agencies = await prisma.agency.findMany({
    where: {
      demoForId: null,
      inbox: { none: { key } },
      shifts: { some: { status: "OPEN", startAt: { gte: now, lte: new Date(+now + 2 * 86_400_000) } } },
    },
    select: { id: true },
    take: limit,
  });
  for (const a of agencies) {
    const p = await planOpen(a.id, 2, now);
    const n = p.steps.length + p.more;
    const can = p.steps.filter((s) => s.pick).length;
    await sendToInbox(a.id, {
      key,
      from: "associate",
      title: `${n} shift${n === 1 ? " has" : "s have"} nobody booked in the next two days`,
      body: can ? `Associate has a plan that covers ${can} of ${n}. Look it over, change what you like and approve it.` : "Nobody of yours is clear to work them. Ask an agency from the Open shifts page.",
      href: can ? "/persona/cover?open=1" : "/shifts/open",
      urgent: true,
      email: "nobody",
    });
  }
  return agencies.length;
}

/** One text for each carer a plan affects. Nothing is sent from here. */
export async function coverTexts(agencyId: string, done: { shiftId: string }[], away?: { carerId: string }) {

  const shifts = await prisma.shift.findMany({ where: { agencyId, id: { in: done.map((d) => d.shiftId) }, status: "BOOKED" }, include: { carer: true, package: true }, orderBy: { startAt: "asc" } });
  const by = new Map<string, typeof shifts>();
  for (const s of shifts) if (s.carer) by.set(s.carer.id, [...(by.get(s.carer.id) ?? []), s]);
  const problem = await problemFor(agencyId);
  const out = [...by.values()].map((mine) => {
    const carer = mine[0]!.carer!;
    const lines = mine.map((s) => `${fmtRange(s.startAt, s.endAt).replace("–", " to ")} at ${s.package.name.replace(/\.$/, "")}`);
    const kept: string[] = [];
    for (const l of lines) if (`${kept.join("; ")}; ${l}`.length < 300) kept.push(l);
    const rest = lines.length - kept.length;
    return {
      carerId: carer.id,
      name: fullName(carer),
      message: `you're booked: ${kept.join("; ")}${rest ? `; and ${rest} more we'll ring you about` : ""}. Reply if you can't make it.`,
      problem: problem(carer, mine[0]!.startAt),
    };
  });
  const c = away ? await prisma.carer.findFirst({ where: { id: away.carerId, agencyId } }) : null;
  if (c && done.length) out.push({ carerId: c.id, name: fullName(c), message: "we've taken you off your visits while you can't work. You don't need to do anything.", problem: problem(c, null) });
  return out;
}
