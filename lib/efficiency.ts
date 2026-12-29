// Persona's Efficiency library (D93): fields of quality social care beyond the
// Aultrum Layers. The Layers ask whether a booking is right; these ask how the
// care around a person is going, from what Flowstate can see: times, people
// and what others said. Never a score of a carer, never about anyone's health.
import type { SignalKind } from "@prisma/client";

import { prisma } from "./db";
import { LATE_AFTER_MINS } from "./decisions";
import { fullName } from "./format";
import { milesBetween } from "./geo";
import { HOME_VISIT_KINDS } from "./package-types";
import { TRAVEL_MPH } from "./qualifiers";

export const PERIOD_DAYS = 28;
/** Fewer than this and a percentage would mislead. */
export const ENOUGH = 10;
const DAY = 86_400_000;
const FAMILIAR_DAYS = 90;
/** Praise and complaints are rarer, so empathy looks back further. */
export const EMPATHY_DAYS = 90;
/** This many concerns before Persona suggests a conversation. */
export const CONCERNS = 2;

export type FieldId = "familiar" | "kept" | "on_time" | "full_time" | "long_enough" | "travel" | "empathy";

export interface Field {
  id: FieldId;
  name: string;
  measures: string;
  why: string;
  sources: { title: string; url: string }[];
  /** What it can't tell you. */
  limits: string;
}

const NICE_TEAM = { title: "NICE QS123: a consistent team", url: "https://www.nice.org.uk/guidance/qs123/chapter/quality-statement-3-consistent-team-of-home-care-workers" };
const NICE_LENGTH = { title: "NICE QS123: length of visits", url: "https://www.nice.org.uk/guidance/QS123/chapter/quality-statement-4-length-of-home-care-visits" };
const NICE_HOME = { title: "NICE NG21: home care", url: "https://www.nice.org.uk/guidance/NG21/chapter/recommendations" };

export const FIELDS: Field[] = [
  {
    id: "familiar",
    name: "Familiar faces",
    measures: "Home visits by a carer who had been to that person in the 90 days before.",
    why: "NICE asks for the same home care workers, so they get to know each other. A 2024 US study of 3,864 people linked more continuity with fewer falls, though it can't prove one caused the other.",
    sources: [NICE_TEAM, { title: "Continuity of home care workers, Innovation in Aging, 2024", url: "https://pubmed.ncbi.nlm.nih.gov/38505005/" }],
    limits: "A new person's first visits always count as unfamiliar.",
  },
  { id: "kept", name: "Visits kept", measures: "Visits that went ahead, out of those that should have.", why: "NICE asks providers to watch missed and late visits closely and put them right quickly, above all for people who live alone.", sources: [NICE_HOME], limits: "A visit with no check-in counts as not kept, even if someone went and forgot to check in." },
  { id: "on_time", name: "On time", measures: `Visits checked in no more than ${LATE_AFTER_MINS} minutes after the start.`, why: "People plan their day around a visit. A late one can leave someone waiting without help.", sources: [NICE_HOME], limits: "It says when, not why. Traffic and an earlier visit that ran over look the same." },
  { id: "full_time", name: "Full time given", measures: "Home visits that lasted at least nine tenths of the time planned.", why: "Welsh Government research links visits being cut short to not enough travel time between them.", sources: [{ title: "Welsh Government: zero-hours contracts and call clipping, 2026", url: "https://www.gov.wales/sites/default/files/statistics-and-research/2026-01/research-exploring-zero-hours-contracts-and-call-clipping-in-domiciliary-care-995030.pdf" }], limits: "Some visits end early because the person wanted that." },
  { id: "long_enough", name: "Long enough", measures: "Home visits planned for 30 minutes or more.", why: "NICE sets 30 minutes as the shortest visit unless a shorter one was agreed, so people have time and dignity.", sources: [NICE_LENGTH], limits: "A shorter visit can be right when it's agreed, for one quick task, with a carer the person knows." },
  { id: "travel", name: "Room to travel", measures: "Visits where the carer had time to get there from the one before, at 20 mph.", why: "NICE asks for enough travel time between visits. Without it, visits run late or get cut short.", sources: [NICE_HOME], limits: "A straight-line estimate. It needs postcodes, and doesn't know the traffic." },
  { id: "empathy", name: "Empathy", measures: "Of what people said about carers in 90 days, how much was good: praise and kind feedback, against complaints and requests for someone else.", why: "Being treated with kindness is what people remember. It isn't a foundation like the Layers; it's something everyone can work towards.", sources: [NICE_HOME], limits: "It only knows what people told you. A complaint can be about something else, or not be fair, and quiet carers get less praise." },
];

export interface Reading {
  id: FieldId;
  /** 0–100, or null when there isn't enough to say. */
  now: number | null;
  before: number | null;
  /** How many it's out of. */
  of: number;
  /** Where to look first: Packages, never carers. */
  look: { label: string; href: string }[];
}

interface Visit {
  id: string;
  packageId: string;
  carerId: string | null;
  status: string;
  cancelledBy: string | null;
  startAt: Date;
  endAt: Date;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  package: { id: string; name: string; kind: string; lat: number | null; lng: number | null };
}

/** For one visit: true or false, or null when the field doesn't apply to it. */
type Judge = (v: Visit) => boolean | null;

function judges(visits: Visit[]): Record<Exclude<FieldId, "empathy">, Judge> {
  const home = new Set<string>(HOME_VISIT_KINDS);
  const went = (v: Visit) => !!v.checkInAt || v.status === "COMPLETED";
  const pair = new Map<string, number[]>();
  const byCarer = new Map<string, Visit[]>();
  for (const v of visits) {
    if (!v.carerId || v.status === "CANCELLED") continue;
    byCarer.set(v.carerId, [...(byCarer.get(v.carerId) ?? []), v]);
    if (went(v)) pair.set(`${v.carerId}:${v.packageId}`, [...(pair.get(`${v.carerId}:${v.packageId}`) ?? []), +v.startAt]);
  }
  const previous = new Map<string, Visit>();
  for (const list of byCarer.values()) {
    list.sort((a, b) => +a.startAt - +b.startAt);
    for (let i = 1; i < list.length; i++) previous.set(list[i]!.id, list[i - 1]!);
  }
  return {
    familiar: (v) => (home.has(v.package.kind) && v.carerId && went(v) ? pair.get(`${v.carerId}:${v.packageId}`)!.some((t) => t < +v.startAt && t >= +v.startAt - FAMILIAR_DAYS * DAY) : null),
    // Cancelled by us or the person isn't a missed visit; cancelled by the carer with nobody in their place is.
    kept: (v) => (v.status === "CANCELLED" ? (v.cancelledBy === "CARER" ? false : null) : v.status === "SUPPLIED" || went(v)),
    on_time: (v) => (v.checkInAt ? Math.round((+v.checkInAt - +v.startAt) / 60_000) <= LATE_AFTER_MINS : null),
    full_time: (v) => (home.has(v.package.kind) && v.checkInAt && v.checkOutAt ? +v.checkOutAt - +v.checkInAt >= 0.9 * (+v.endAt - +v.startAt) : null),
    long_enough: (v) => (home.has(v.package.kind) && v.status !== "CANCELLED" ? +v.endAt - +v.startAt >= 30 * 60_000 : null),
    travel: (v) => {
      const p = previous.get(v.id);
      if (!p || +v.startAt - +p.endAt > 3 * 3_600_000 || p.packageId === v.packageId) return null;
      const miles = milesBetween(p.package, v.package);
      return miles === null ? null : ((+v.startAt - +p.endAt) / 3_600_000) * TRAVEL_MPH >= miles;
    },
  };
}

const percent = (yes: number, of: number) => (of < ENOUGH ? null : Math.round((100 * yes) / of));

/** The six fields that come from visits. Pure, so the maths can be checked by hand. */
export function readVisits(visits: Visit[], now: Date): Reading[] {
  const from = new Date(+now - PERIOD_DAYS * DAY);
  const earlier = new Date(+from - PERIOD_DAYS * DAY);
  const over = visits.filter((v) => v.endAt < now);
  const rules = judges(over);
  return (Object.keys(rules) as (keyof typeof rules)[]).map((id) => {
    const count = (a: Date, b: Date) => {
      const seen = over.filter((v) => v.startAt >= a && v.startAt < b).flatMap((v) => (rules[id](v) === null ? [] : [{ v, good: rules[id](v)! }]));
      return { seen, of: seen.length, yes: seen.filter((s) => s.good).length };
    };
    const cur = count(from, now);
    const was = count(earlier, from);
    const by = new Map<string, { name: string; bad: number; of: number }>();
    for (const { v, good } of cur.seen) {
      const g = by.get(v.packageId) ?? { name: v.package.name, bad: 0, of: 0 };
      g.of++;
      if (!good) g.bad++;
      by.set(v.packageId, g);
    }
    return {
      id,
      now: percent(cur.yes, cur.of),
      before: percent(was.yes, was.of),
      of: cur.of,
      look: cur.of < ENOUGH ? [] : [...by].filter(([, g]) => g.bad).sort((a, b) => b[1].bad - a[1].bad).slice(0, 3).map(([pid, g]) => ({ label: `${g.name}: ${g.bad} of ${g.of}`, href: `/packages/${pid}` })),
    };
  });
}

// ── Empathy ──────────────────────────────────────────────────────────────

interface Said {
  kind: SignalKind;
  value: number | null;
  at: Date;
  carerId: string;
}
const kind = (s: Said) => s.kind === "PRAISE" || (s.kind === "COORDINATOR_FEEDBACK" && (s.value ?? 0) > 0);
const concern = (s: Said) => s.kind === "COMPLAINT" || s.kind === "CHANGE_CARER_ASKED" || (s.kind === "COORDINATOR_FEEDBACK" && (s.value ?? 0) < 0);

export interface Talk {
  carerId: string;
  name: string;
  /** What was said, counted, the good first. */
  said: string;
  /** How to approach it. */
  idea: string;
}

const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : "");

export function readEmpathy(said: Said[], names: Map<string, string>, now: Date): { reading: Reading; talks: Talk[] } {
  const from = +now - EMPATHY_DAYS * DAY;
  const share = (list: Said[]) => percent(list.filter(kind).length, list.filter((s) => kind(s) || concern(s)).length);
  const cur = said.filter((s) => +s.at >= from);
  const was = said.filter((s) => +s.at < from && +s.at >= from - EMPATHY_DAYS * DAY);
  const talks: Talk[] = [];
  for (const [carerId, name] of names) {
    const mine = cur.filter((s) => s.carerId === carerId);
    if (mine.filter(concern).length < CONCERNS) continue;
    const n = (k: SignalKind) => mine.filter((s) => s.kind === k && (k !== "COORDINATOR_FEEDBACK" || concern(s))).length;
    const good = mine.filter(kind).length;
    talks.push({
      carerId,
      name,
      said: [count(good, "kind word"), count(n("COMPLAINT"), "complaint"), count(n("CHANGE_CARER_ASKED"), "request for someone else", "requests for someone else"), count(n("COORDINATOR_FEEDBACK"), "concern from the office", "concerns from the office")].filter(Boolean).join(", "),
      idea: n("CHANGE_CARER_ASKED") && !n("COMPLAINT") ? "It may be the match, not the carer. Ask both sides how visits feel before changing anything." : "Ask how they are and how visits have been feeling, then agree one thing to try. A shadowed visit or some coaching may help.",
    });
  }
  // By name, so it never reads as a league table.
  talks.sort((a, b) => a.name.localeCompare(b.name));
  return { reading: { id: "empathy", now: share(cur), before: share(was), of: cur.filter((s) => kind(s) || concern(s)).length, look: [] }, talks };
}

export async function efficiency(agencyId: string, now = new Date()) {
  const [visits, said, carers] = await Promise.all([
    prisma.shift.findMany({
      where: { agencyId, startAt: { gte: new Date(+now - (2 * PERIOD_DAYS + FAMILIAR_DAYS) * DAY), lt: now } },
      select: { id: true, packageId: true, carerId: true, status: true, cancelledBy: true, startAt: true, endAt: true, checkInAt: true, checkOutAt: true, package: { select: { id: true, name: true, kind: true, lat: true, lng: true } } },
    }),
    prisma.signal.findMany({ where: { agencyId, kind: { in: ["PRAISE", "COMPLAINT", "CHANGE_CARER_ASKED", "COORDINATOR_FEEDBACK"] }, at: { gte: new Date(+now - 2 * EMPATHY_DAYS * DAY) } }, select: { kind: true, value: true, at: true, carerId: true } }),
    prisma.carer.findMany({ where: { agencyId, status: { not: "INACTIVE" } }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  const { reading, talks } = readEmpathy(said, new Map(carers.map((c) => [c.id, fullName(c)])), now);
  return { readings: [...readVisits(visits, now), reading], talks };
}
