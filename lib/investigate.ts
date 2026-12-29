// Looking into a Case with the Efficiency library (D98): what the records show
// about each determinant around the time it happened. Facts and questions for a
// person to weigh. It never says who was to blame or what caused it.
import type { SignalKind } from "@prisma/client";

import { bestCheck, expiryState } from "./checks";
import { prisma } from "./db";
import { LATE_AFTER_MINS } from "./decisions";
import { DETERMINANT, type DeterminantId } from "./determinants";
import { fmtTime } from "./format";
import { genderFit, preferenceWords } from "./gender";
import { milesBetween } from "./geo";
import { determinantsFor } from "./jobs";
import { speaks, wanted } from "./language";
import { HOME_VISIT_KINDS } from "./package-types";
import { TRAVEL_MPH } from "./qualifiers";

const DAY = 86_400_000;
const MIN = 60_000;

export interface Factor {
  id: DeterminantId;
  name: string;
  /** part: may have played a part. fine: nothing stands out. ask: the records can't say, so a person should. */
  state: "part" | "fine" | "ask";
  found: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function caseFactors(agencyId: string, caseId: string): Promise<Factor[]> {
  const c = await prisma.incident.findFirst({ where: { id: caseId, agencyId }, select: { category: true, shiftId: true, packageId: true, carerId: true, occurredAt: true } });
  if (!c?.packageId && !c?.shiftId) return [];
  const include = { carer: { include: { checks: true } }, package: true, jobRole: true } as const;
  // The visit it names, or that carer's visit nearest the time. With neither, no visit is guessed.
  const shift = c.shiftId
    ? await prisma.shift.findFirst({ where: { id: c.shiftId, agencyId }, include })
    : !c.carerId
      ? undefined
      : (
        await prisma.shift.findMany({
          where: { agencyId, packageId: c.packageId!, carerId: c.carerId, startAt: { gte: new Date(+c.occurredAt - 12 * 3_600_000), lte: new Date(+c.occurredAt + 12 * 3_600_000) } },
          include,
        })
      ).sort((a, b) => Math.abs(+a.startAt - +c.occurredAt) - Math.abs(+b.startAt - +c.occurredAt))[0];
  const packageId = shift?.packageId ?? c.packageId!;
  const at = shift?.startAt ?? c.occurredAt;
  const carerId = c.carerId ?? shift?.carerId ?? null;
  const [pkg, carer, recent, said, own] = await Promise.all([
    prisma.package.findFirstOrThrow({ where: { id: packageId, agencyId }, include: { members: { where: { endedOn: null }, select: { language: true } } } }),
    carerId ? prisma.carer.findFirst({ where: { id: carerId, agencyId }, include: { checks: true } }) : null,
    prisma.shift.findMany({ where: { agencyId, packageId, carerId: { not: null }, checkInAt: { not: null }, startAt: { gte: new Date(+at - 90 * DAY), lt: at } }, select: { carerId: true, startAt: true, checkInAt: true } }),
    carerId ? prisma.signal.findMany({ where: { agencyId, carerId, packageId, at: { gte: new Date(+at - 90 * DAY), lt: at }, kind: { in: ["PRAISE", "COMPLAINT", "CHANGE_CARER_ASKED", "SWAP_OFF"] } }, select: { kind: true } }) : [],
    shift && carerId ? prisma.shift.findFirst({ where: { agencyId, carerId, status: { in: ["BOOKED", "COMPLETED"] }, id: { not: shift.id }, endAt: { lte: shift.startAt, gte: new Date(+shift.startAt - 3 * 3_600_000) } }, orderBy: { endAt: "desc" }, include: { package: true } }) : null,
  ]);
  const beside = shift ? await prisma.shift.findMany({ where: { agencyId, packageId, id: { not: shift.id }, carerId: { not: null }, status: { in: ["BOOKED", "COMPLETED"] }, startAt: { lt: shift.endAt }, endAt: { gt: shift.startAt } }, include }) : [];
  const who = carer?.firstName ?? "The carer";
  const home = (HOME_VISIT_KINDS as readonly string[]).includes(pkg.kind);
  const out = new Map<DeterminantId, Omit<Factor, "id" | "name">>();
  const put = (id: DeterminantId, state: Factor["state"], found: string) => void out.set(id, { state, found });

  const month = recent.filter((v) => +v.startAt >= +at - 28 * DAY);
  const faces = new Set(month.map((v) => v.carerId)).size;
  const before = recent.filter((v) => v.carerId === carerId).length;
  const facesSay = `${plural(faces, "different carer")} in the four weeks before`;
  if (carer && !before) put("familiar_faces", "part", `Nothing shows ${who} had been there in the 90 days before. There had been ${facesSay}.`);
  else if (home && faces >= 5) put("familiar_faces", "part", `There had been ${facesSay}.`);
  else if (carer) put("familiar_faces", "fine", `${who} had been ${plural(before, "time")} in the 90 days before.`);
  else put("familiar_faces", "fine", `There had been ${facesSay}.`);

  // Training as it stands in the records, against the day.
  const need = shift?.jobRole?.requiredTraining ?? [];
  const there = [...(carer ? [carer] : []), ...beside.flatMap((b) => (b.carer && b.carerId !== carerId ? [b.carer] : []))];
  const gaps = there.flatMap((p) => need.filter((t) => ["MISSING", "EXPIRED"].includes(expiryState(bestCheck(p.checks, "TRAINING", t), at))).map((t) => `${p.firstName} has no in-date ${t} recorded`));
  const allNew = there.length > 1 && there.every((p) => !recent.some((v) => v.carerId === p.id));
  if (gaps.length || allNew) put("skill_mix", "part", [...gaps, ...(allNew ? ["none of the carers there had been before"] : [])].join("; ").replace(/^./, (x) => x.toUpperCase()) + ".");
  else if (!shift) put("skill_mix", "ask", "No visit is linked to this Case, so who was there and their training can't be checked. Link the visit.");
  else if (!need.length) put("skill_mix", "ask", "The visit has no role with training set. Did they have the training for what was being done?");
  else put("skill_mix", "fine", `${there.length > 1 ? "Everyone there" : who} had the training the role asks for.`);

  const lang = wanted(pkg.language);
  const others = [...new Set(pkg.members.flatMap((m) => wanted(m.language) ?? []))];
  const personal = c.category === "COMPLAINT" || c.category === "CONDUCT";
  const fair = "Is it about what happened, or about who the carer is? If it's their race, accent or religion, support them.";
  if (lang && there.length && !there.some((p) => speaks(p.languages, lang))) put("ethnic_barriers", "part", `They asked for ${lang}, and nobody there has it recorded. Could they understand each other?${personal ? ` ${fair}` : ""}`);
  else if (personal) put("ethnic_barriers", "ask", fair);
  else if (lang && there.length) put("ethnic_barriers", "fine", `They asked for ${lang}, and someone there speaks it.`);
  else if (others.length) put("ethnic_barriers", "ask", `Some people there speak ${others.join(", ")}. Was the person one of them, and could they understand each other?`);
  else put("ethnic_barriers", "ask", "No language is recorded for them. Could they and the carer understand each other?");

  const n = (k: SignalKind) => said.filter((s) => s.kind === k).length;
  const bad = [n("COMPLAINT") && plural(n("COMPLAINT"), "complaint"), n("CHANGE_CARER_ASKED") && plural(n("CHANGE_CARER_ASKED"), "request for someone else", "requests for someone else")].filter(Boolean);
  const good = n("PRAISE") ? `${plural(n("PRAISE"), "piece")} of praise` : "";
  if (carer) put("empathy", bad.length ? "part" : "fine", bad.length ? `Before this: ${[good, ...bad].filter(Boolean).join(", ")}. It may be the match. Hear ${who}'s side.` : good ? `${good} for them before this, and no concerns.` : "Nobody had raised a concern about them together.");

  if (shift) {
    const lateBy = shift.checkInAt ? Math.round((+shift.checkInAt - +shift.startAt) / MIN) : null;
    const late = month.filter((v) => (+v.checkInAt! - +v.startAt) / MIN > LATE_AFTER_MINS).length;
    const often = late > 1 ? ` ${late} of the ${month.length} visits in the four weeks before were late too.` : "";
    if (lateBy === null) put("reliability", "part", `No check-in for the ${fmtTime(shift.startAt)} visit. Did anyone go?${often}`);
    else if (lateBy > LATE_AFTER_MINS) put("reliability", "part", `The visit started ${lateBy} minutes late.${often}`);
    else put("reliability", late > 1 && late * 4 >= month.length ? "part" : "fine", `The visit started on time.${often}`);

    const planned = Math.round((+shift.endAt - +shift.startAt) / MIN);
    const actual = shift.checkInAt && shift.checkOutAt ? Math.round((+shift.checkOutAt - +shift.checkInAt) / MIN) : null;
    if (home && planned < 30) put("time", "part", `Only ${planned} minutes were planned. Was that agreed, and was it enough?`);
    else if (actual !== null && actual < planned * 0.9) put("time", "part", `It lasted ${actual} of the ${planned} minutes planned.`);
    else if (actual !== null) put("time", "fine", `It had the ${planned} minutes planned.`);
    else put("time", "ask", `${planned} minutes were planned. There's no check-out to say how long it lasted.`);

    if (own) {
      const miles = own.packageId === packageId ? 0 : milesBetween(own.package, pkg);
      const gap = Math.round((+shift.startAt - +own.endAt) / MIN);
      const needs = miles === null ? null : Math.ceil((miles / TRAVEL_MPH) * 60);
      if (needs === null) put("travel", "ask", `${who} came from another visit ${gap} minutes before. Without postcodes the journey can't be checked.`);
      else put("travel", needs > gap ? "part" : "fine", `${who} had ${gap} minutes to travel ${miles!.toFixed(1)} miles, which takes about ${needs}.`);
    } else if (carer) put("travel", "fine", `${who} had no visit in the three hours before.`);
  }

  if (genderFit(pkg.preferredCarerGender, carer?.gender) === "mismatch") put("choice", "part", `This person ${preferenceWords(pkg.preferredCarerGender!)}, and that wasn't followed.`);
  // Asking to come off says something about the match, not about the carer's kindness.
  else if (n("SWAP_OFF") > 1) put("choice", "part", `${who} had asked to come off visits here ${plural(n("SWAP_OFF"), "time")}. Did anyone ask why?`);
  else put("choice", "ask", "Had they asked for anything about who comes or when, that wasn't followed?");

  const rank = { part: 0, ask: 1, fine: 2 };
  return determinantsFor("case")
    .flatMap((d) => (out.has(d.id) ? [{ id: d.id, name: DETERMINANT[d.id].name, ...out.get(d.id)! }] : []))
    .sort((a, b) => rank[a.state] - rank[b.state]);
}
