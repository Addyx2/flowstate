// Acting early with the Efficiency library (D98): the few things worth
// improving before they become a problem, for the whole organisation or one
// Package. Each names a determinant, says why, and what to do next.
import { bestCheck, expiryState } from "./checks";
import { prisma } from "./db";
import { LATE_AFTER_MINS } from "./decisions";
import { DETERMINANT, type DeterminantId } from "./determinants";
import { efficiency } from "./efficiency";
import { determinantsFor } from "./jobs";
import { speaks, wanted } from "./language";
import { HOME_VISIT_KINDS } from "./package-types";

const DAY = 86_400_000;
export const MANY_FACES = 4;

export interface Improvement {
  key: string;
  determinant: DeterminantId;
  name: string;
  title: string;
  why: string;
  href: string;
  /** What to ask Associate. */
  ask: string;
}

const names = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

export async function lookAhead(agencyId: string, opts: { packageId?: string; now?: Date } = {}): Promise<Improvement[]> {
  const now = opts.now ?? new Date();
  const pkgWhere = opts.packageId ? { packageId: opts.packageId } : {};
  const [packages, carers, coming, past, quality] = await Promise.all([
    prisma.package.findMany({ where: { agencyId, active: true, ...(opts.packageId ? { id: opts.packageId } : {}) }, include: { team: true, members: { where: { endedOn: null }, select: { language: true } } }, orderBy: { name: "asc" } }),
    prisma.carer.findMany({ where: { agencyId, status: "ACTIVE" }, include: { checks: true }, orderBy: { firstName: "asc" } }),
    prisma.shift.findMany({ where: { agencyId, ...pkgWhere, status: "BOOKED", carerId: { not: null }, startAt: { gt: now, lte: new Date(+now + 7 * DAY) } }, include: { jobRole: true }, orderBy: { startAt: "asc" } }),
    prisma.shift.findMany({ where: { agencyId, ...pkgWhere, checkInAt: { not: null }, startAt: { gte: new Date(+now - 90 * DAY), lt: now } }, select: { packageId: true, carerId: true, startAt: true, checkInAt: true } }),
    opts.packageId ? null : efficiency(agencyId, now),
  ]);
  const byId = new Map(carers.map((c) => [c.id, c]));
  const known = new Set(past.map((v) => `${v.carerId}:${v.packageId}`));
  const found: (Improvement & { size: number })[] = [];
  const add = (determinant: DeterminantId, id: string, size: number, x: Pick<Improvement, "title" | "why" | "href" | "ask">) => found.push({ key: `${determinant}:${id}`, determinant, name: DETERMINANT[determinant].name, size, ...x });

  for (const p of packages) {
    const about = `About: package "${p.name}" (packageId ${p.id})`;
    const href = `/packages/${p.id}`;
    const next = coming.filter((s) => s.packageId === p.id);
    const going = [...new Set(next.map((s) => s.carerId!))];
    const home = (HOME_VISIT_KINDS as readonly string[]).includes(p.kind);

    for (const lang of new Set([wanted(p.language), ...p.members.map((m) => wanted(m.language))].flatMap((l) => l ?? []))) {
      if (!next.length || going.some((id) => speaks(byId.get(id)?.languages ?? [], lang))) continue;
      const can = carers.filter((c) => speaks(c.languages, lang)).map((c) => c.firstName);
      add("ethnic_barriers", `${p.id}:${lang}`, 5, {
        title: `Nobody going to ${p.name} this week has ${lang} recorded`,
        why: can.length ? `${names(can)} ${can.length === 1 ? "speaks" : "speak"} it.` : "No carer has it recorded. Ask the team, or plan for an interpreter or family contact.",
        href,
        ask: `Someone at this Package speaks ${lang} and nobody booked this week has it recorded. What could we do?\n\n${about}`,
      });
    }

    const need = [...new Set(next.flatMap((s) => s.jobRole?.requiredTraining ?? []))];
    const team = p.team.flatMap((t) => byId.get(t.carerId) ?? []);
    for (const t of need) {
      const have = team.filter((c) => !["MISSING", "EXPIRED"].includes(expiryState(bestCheck(c.checks, "TRAINING", t), now)));
      if (!team.length || have.length > 1 || (have.length === 1 && team.length === 1)) continue;
      add("skill_mix", `${p.id}:${t}`, have.length ? 2 : 6, {
        title: have.length ? `Only ${have[0]!.firstName} on ${p.name}'s team has ${t}` : `Nobody on ${p.name}'s team has ${t} in date`,
        why: have.length ? "If they can't come, nobody on the team can stand in." : "Visits booked this week ask for it.",
        href: `/workforce/teams/${p.id}`,
        ask: `Look at the skill mix for ${t} on this team. Who could train, or join?\n\n${about}`,
      });
    }
    const pairs = next.filter((s) => {
      const both = next.filter((o) => o.id !== s.id && o.carerId !== s.carerId && o.startAt < s.endAt && o.endAt > s.startAt);
      return both.length && [s, ...both].every((o) => !known.has(`${o.carerId}:${p.id}`));
    });
    if (home && pairs.length)
      add("skill_mix", `${p.id}:new`, 5, { title: `Two carers new to ${p.name} are booked together`, why: "Nobody there would know them. Swap one for someone who does.", href: `/shifts/${pairs[0]!.id}`, ask: `Two carers who haven't been before are booked together. Who could take one of the places?\n\n${about}` });

    if (home && going.length >= MANY_FACES)
      add("familiar_faces", p.id, going.length - 1, { title: `${p.name} will see ${going.length} different carers this week`, why: "Fewer, familiar faces are easier on people.", href, ask: `How could this week's visits go to fewer different carers?\n\n${about}` });

    const month = past.filter((v) => v.packageId === p.id && +v.startAt >= +now - 28 * DAY);
    const late = month.filter((v) => (+v.checkInAt! - +v.startAt) / 60_000 > LATE_AFTER_MINS).length;
    if (late >= 3 && late * 4 >= month.length)
      add("reliability", p.id, 4, { title: `${late} of the last ${month.length} visits to ${p.name} started late`, why: "Look at the journeys before them and the times agreed.", href, ask: `Visits here often start late. What in the arrangements could be causing it, and what could we change?\n\n${about}` });
  }
  for (const t of quality?.talks ?? [])
    add("empathy", t.carerId, 3, { title: `A supportive talk with ${t.name}`, why: `In 90 days: ${t.said}. ${t.idea}`, href: `/workforce/directory/${t.carerId}`, ask: `Help me prepare a supportive talk with this carer: what's gone well, what's been raised, and how to ask.\n\nAbout: carer "${t.name}" (carerId ${t.carerId})` });

  const order = determinantsFor("ahead").map((d) => d.id);
  return found.sort((a, b) => b.size - a.size || order.indexOf(a.determinant) - order.indexOf(b.determinant)).map(({ size: _, ...x }) => x);
}
