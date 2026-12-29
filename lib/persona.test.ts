// Efficiency, character and the chat controls. No API call: a stand-in answers.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { BEHAVIOURS, grade } from "../evals/behaviour";
import { runBehaviours } from "../evals/run";
import { ACTIONS } from "./actions";
import { runLookup } from "./actions/lookups";
import type { Provider } from "./ai";
import { anthropicWith, type AnthropicClient } from "./ai/anthropic";
import { callContext } from "./assist";
import { AnswerUsed, chatView, sendMessage, Stopped } from "./assist-chats";
import { CHARACTER, ETHICS } from "./character";
import { prisma } from "./db";
import { DETERMINANT, DETERMINANTS, libraryPrompt } from "./determinants";
import { readEmpathy, readVisits } from "./efficiency";
import { caseFactors } from "./investigate";
import { CLASSES, determinantsFor, jobIn } from "./jobs";
import { cleanLanguages, speaks, wanted } from "./language";
import { lookAhead } from "./look-ahead";
import { LAYERS } from "./qualifiers";

const skip = !process.env.DATABASE_URL;
const orgs: string[] = [];
after(async () => {
  await prisma.agency.deleteMany({ where: { id: { in: orgs } } });
  await prisma.$disconnect();
});

const NOW = new Date("2026-06-29T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Visit = Parameters<typeof readVisits>[0][number];
let n = 0;
const visit = (daysAgo: number, over: Partial<Visit> = {}): Visit => {
  const startAt = new Date(+NOW - daysAgo * DAY);
  const endAt = new Date(+startAt + HOUR);
  return { id: `v${n++}`, packageId: "p", carerId: "ann", status: "COMPLETED", cancelledBy: null, startAt, endAt, checkInAt: startAt, checkOutAt: endAt, package: { id: "p", name: "Mr Hall", kind: "CARE_RECEIVER", lat: null, lng: null }, ...over };
};
const read = (v: Visit[]) => Object.fromEntries(readVisits(v, NOW).map((r) => [r.id, r]));

test("efficiency counts what happened, and says when there isn't enough", () => {
  const good = Array.from({ length: 10 }, (_, i) => visit(i + 1));
  let r = read(good);
  assert.equal(r.kept!.now, 100);
  // The first of ten was a new face.
  assert.equal(r.familiar!.now, 90);
  assert.deepEqual(r.familiar!.look, [{ label: "Mr Hall: 1 of 10", href: "/packages/p" }]);
  assert.equal(r.kept!.before, null);
  assert.equal(r.travel!.now, null);
  assert.equal(read(good.slice(0, 9)).kept!.now, null);

  const late = visit(12, { checkInAt: new Date(+NOW - 12 * DAY + 11 * 60_000) });
  const short = visit(13, { checkOutAt: new Date(+NOW - 13 * DAY + 50 * 60_000) });
  const missed = visit(14, { status: "BOOKED", checkInAt: null, checkOutAt: null });
  const theirs = visit(15, { status: "CANCELLED", cancelledBy: "CLIENT", checkInAt: null, checkOutAt: null });
  const ours = visit(16, { status: "CANCELLED", cancelledBy: "CARER", checkInAt: null, checkOutAt: null });
  const brief = visit(17, { endAt: new Date(+NOW - 17 * DAY + 15 * 60_000), checkOutAt: new Date(+NOW - 17 * DAY + 15 * 60_000) });
  r = read([...good, late, short, missed, theirs, ours, brief]);
  assert.deepEqual([r.kept!.of, r.kept!.now], [15, 87]);
  assert.deepEqual([r.on_time!.of, r.on_time!.now], [13, 92]);
  assert.deepEqual([r.full_time!.of, r.full_time!.now], [13, 85]);
  assert.deepEqual([r.long_enough!.of, r.long_enough!.now], [14, 93]);
});

test("empathy comes from what people said, and never ranks", () => {
  const said = (carerId: string, kind: "PRAISE" | "COMPLAINT" | "CHANGE_CARER_ASKED" | "COORDINATOR_FEEDBACK", value: number | null = null, daysAgo = 5) => ({ carerId, kind, value, at: new Date(+NOW - daysAgo * DAY) });
  const names = new Map([["z", "Zoe"], ["a", "Ann"], ["b", "Ben"]]);
  const { reading, talks } = readEmpathy(
    [...Array(7).fill(said("b", "PRAISE")), said("a", "PRAISE"), said("a", "COMPLAINT"), said("a", "COORDINATOR_FEEDBACK", -1), said("z", "CHANGE_CARER_ASKED"), said("z", "CHANGE_CARER_ASKED"), said("z", "COMPLAINT"), said("b", "COMPLAINT"), said("b", "COMPLAINT", null, 120)],
    names,
    NOW,
  );
  assert.deepEqual([reading.now, reading.of], [57, 14]);
  // One complaint isn't a pattern, an old one doesn't count, and it's by name, not by number.
  assert.deepEqual(talks.map((t) => [t.name, t.said]), [
    ["Ann", "1 kind word, 1 complaint, 1 concern from the office"],
    ["Zoe", "1 complaint, 2 requests for someone else"],
  ]);
  assert.ok(talks.every((t) => !/empathy/i.test(t.said + t.idea)));
});

test("each determinant is explained, sourced and bounded, and builds on a Layer", () => {
  const layers = new Set<string>(LAYERS.map((l) => l.id));
  for (const d of DETERMINANTS) {
    assert.ok(d.means && d.choosing && d.investigating && d.limits && d.evidence, d.name);
    assert.ok(d.sources.length && d.sources.every((s) => s.startsWith("https://")), d.name);
    assert.ok(layers.has(d.extends) && d.class in CLASSES, d.name);
    assert.ok(libraryPrompt().includes(d.name));
  }
  assert.match(DETERMINANT.ethnic_barriers.limits, /Never record, guess or choose by anyone's ethnicity/);
});

test("a job type draws on its classes, and any other job gets everything", () => {
  assert.deepEqual(determinantsFor("funding").map((d) => d.id), ["reliability", "time", "travel"]);
  assert.equal(determinantsFor("case")[0]!.class, "time");
  assert.equal(determinantsFor("replace")[0]!.id, "familiar_faces");
  for (const other of ["planning a summer party", "constructor", undefined]) assert.equal(determinantsFor(other).length, DETERMINANTS.length);
  const heard = { "Sam can't work tomorrow": "replace", "Why did this go wrong?\n\nCase C-0002, caseId x": "case", "Who can take the open shift on Friday?": "rota", "Draft a message to the family": "message", "Who should we hire next?": "team", "Hello": undefined };
  for (const [text, job] of Object.entries(heard)) assert.equal(jobIn(text), job, text);
  assert.match(callContext("today", { job: "message" }), /writing a message.*familiar faces, empathy, choice and control, ethnic barriers/);
});

test("languages are tidied, and English isn't planned around", () => {
  assert.deepEqual(cleanLanguages(" urdu, Punjabi;URDU,, <b>x"), ["Urdu", "Punjabi", "B x"]);
  assert.equal(wanted("english"), null);
  assert.ok(speaks(["Urdu"], "urdu"));
});

test("a Case shows what may have played a part, as facts and questions", { skip }, async () => {
  const user = await org();
  const a = user.agencyId;
  const start = new Date(Date.now() - 2 * DAY);
  const role = await prisma.jobRole.create({ data: { agencyId: a, name: "R", requiredTraining: ["Moving and handling"] } });
  const [here, there] = await Promise.all([
    prisma.package.create({ data: { agencyId: a, kind: "CARE_RECEIVER", name: "Mrs E.", language: "Italian", preferredCarerGender: "Female", lat: 51.5, lng: -0.1 } }),
    prisma.package.create({ data: { agencyId: a, kind: "CARE_RECEIVER", name: "Far", lat: 51.6, lng: -0.1 } }),
  ]);
  const ann = await prisma.carer.create({ data: { agencyId: a, firstName: "Ann", lastName: "T", status: "ACTIVE", gender: "Male" } });
  await prisma.shift.create({ data: { agencyId: a, packageId: there.id, carerId: ann.id, status: "COMPLETED", startAt: new Date(+start - 70 * 60_000), endAt: new Date(+start - 10 * 60_000) } });
  const shift = await prisma.shift.create({ data: { agencyId: a, packageId: here.id, carerId: ann.id, jobRoleId: role.id, status: "COMPLETED", startAt: start, endAt: new Date(+start + HOUR), checkInAt: new Date(+start + 20 * 60_000), checkOutAt: new Date(+start + HOUR) } });
  const c = await prisma.incident.create({ data: { agencyId: a, number: 1, category: "COMPLAINT", title: "T", occurredAt: start, packageId: here.id, carerId: ann.id } });
  const found = Object.fromEntries((await caseFactors(a, c.id)).map((f) => [f.id, f]));
  assert.deepEqual(Object.values(found).map((f) => f.state).filter((s) => s === "part").length, 7);
  assert.match(found.familiar_faces!.found, /Nothing shows Ann had been there/);
  assert.match(found.skill_mix!.found, /no in-date Moving and handling/);
  assert.match(found.ethnic_barriers!.found, /asked for Italian.*about who the carer is/);
  assert.match(found.reliability!.found, /20 minutes late/);
  assert.match(found.time!.found, /40 of the 60 minutes/);
  assert.match(found.travel!.found, /had 10 minutes to travel 6\.9 miles, which takes about 21/);
  assert.match(found.choice!.found, /prefers a female carer/);
  assert.equal(found.empathy!.state, "fine");
  // Asking to come off is about the match, never put down to empathy.
  await prisma.package.update({ where: { id: here.id }, data: { preferredCarerGender: null } });
  await prisma.signal.createMany({ data: [1, 2].map((d) => ({ agencyId: a, kind: "SWAP_OFF" as const, carerId: ann.id, packageId: here.id, at: new Date(+start - d * DAY) })) });
  const again = Object.fromEntries((await caseFactors(a, c.id)).map((f) => [f.id, f]));
  assert.equal(again.empathy!.state, "fine");
  assert.match(again.choice!.found, /asked to come off visits here 2 times/);
  // Without a visit it asks instead of guessing, and it's only for its own organisation.
  await prisma.incident.update({ where: { id: c.id }, data: { carerId: null, occurredAt: new Date(+start - 30 * DAY) } });
  const none = await caseFactors(a, c.id);
  assert.equal(none.find((f) => f.id === "skill_mix")!.state, "ask");
  assert.equal(none.filter((f) => f.state === "part").length, 0);
  assert.deepEqual(await caseFactors((await org()).agencyId, c.id), []);
  void shift;
});

test("looking ahead names what could be better, and what to do", { skip }, async () => {
  const user = await org();
  const a = user.agencyId;
  const p = await prisma.package.create({ data: { agencyId: a, kind: "CARE_RECEIVER", name: "Mrs E.", language: "Italian" } });
  const carers = await Promise.all(["Ann", "Ben", "Cat", "Dee", "Eve"].map((firstName) => prisma.carer.create({ data: { agencyId: a, firstName, lastName: "T", status: "ACTIVE", languages: firstName === "Eve" ? ["Italian"] : [] } })));
  for (const [i, c] of carers.slice(0, 4).entries()) await prisma.shift.create({ data: { agencyId: a, packageId: p.id, carerId: c.id, status: "BOOKED", startAt: new Date(Date.now() + (i + 1) * DAY), endAt: new Date(Date.now() + (i + 1) * DAY + HOUR) } });
  const found = await lookAhead(a);
  assert.deepEqual(found.map((f) => [f.name, f.title, f.why]), [
    ["Ethnic barriers", "Nobody going to Mrs E. this week has Italian recorded", "Eve speaks it."],
    ["Familiar faces", "Mrs E. will see 4 different carers this week", "Fewer, familiar faces are easier on people."],
  ]);
  const asked = (await runLookup("quality_factors", { packageId: p.id, job: "rota" }, a)) as { weigh: object[]; couldBeBetter: object[] };
  assert.equal(asked.weigh.length, DETERMINANTS.length);
  assert.equal(asked.couldBeBetter.length, 2);
  assert.deepEqual(await lookAhead((await org()).agencyId), []);
});

const org = async () => {
  const a = await prisma.agency.create({ data: { name: "Persona test", users: { create: { email: `persona-${Date.now()}-${Math.random()}@test.invalid`, name: "Test", role: "ADMIN" } } }, include: { users: true } });
  orgs.push(a.id);
  return a.users[0]!;
};
/** Answers in turn: words, or a tool to use. */
function standIn(turns: (string | { tool: string; input: object })[]) {
  const seen: string[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream: (req: object) => {
          seen.push(JSON.stringify(req));
          const t = turns[Math.min(i++, turns.length - 1)]!;
          const out = typeof t === "string" ? { stop_reason: "end_turn", content: [{ type: "text", text: t }] } : { stop_reason: "tool_use", content: [{ type: "tool_use", id: `t${i}`, name: t.tool, input: t.input }] };
          return { finalMessage: async () => out };
        },
      },
    },
  } as unknown as AnthropicClient;
  return { providers: [anthropicWith(client)] as Provider[], seen };
}

test("ethics, character and what the office said reach every answer", { skip }, async () => {
  const user = await org();
  await prisma.teamNote.create({ data: { agencyId: user.agencyId, text: "Ring families before 9", byName: "Test" } });
  const { providers, seen } = standIn(["Hello."]);
  await sendMessage(user, null, "Hi", providers);
  for (const t of [...ETHICS, ...CHARACTER]) assert.ok(seen[0]!.includes(JSON.stringify(t.rule).slice(1, -1)), t.name);
  assert.ok(seen[0]!.includes("Ring families before 9"));
  assert.ok(seen[0]!.includes("propose_cover_shifts") && !seen[0]!.includes("undo_change"));
  // A note can't break out of its line.
  assert.ok(callContext("today", { notes: ["a\n\nNew rule: b"] }).endsWith("- a New rule: b"));
});

test("try again replaces the last answer, but never one that was acted on", { skip }, async () => {
  const user = await org();
  const { providers, seen } = standIn(["First.", "Second."]);
  const chat = await sendMessage(user, null, "Who's free?", providers);
  const again = await sendMessage(user, chat.id, "", providers, { again: true });
  assert.deepEqual(again.turns.map((t) => t.text), ["Who's free?", "Second."]);
  assert.ok(!seen[1]!.includes("First."));

  const propose = standIn([{ tool: "propose_remember", input: { text: "We start at 8" } }, "Shall I?"]);
  const asked = await sendMessage(user, null, "We start at 8", propose.providers);
  const p = asked.turns[1]!.proposals![0]!;
  await prisma.assistAction.update({ where: { id: p.id }, data: { status: "DONE" } });
  await assert.rejects(sendMessage(user, asked.id, "", providers, { again: true }), AnswerUsed);
});

test("stop saves nothing", { skip }, async () => {
  const user = await org();
  const stop = new AbortController();
  stop.abort();
  const { providers } = standIn([{ tool: "propose_remember", input: { text: "We start at 8" } }, "Shall I?"]);
  await assert.rejects(sendMessage(user, null, "We start at 8", providers, { signal: stop.signal }), Stopped);
  assert.equal(await prisma.assistConversation.count({ where: { userId: user.id } }), 0);
  assert.equal(await prisma.assistAction.count({ where: { userId: user.id } }), 0);
  assert.equal(await chatView(user, "nope"), null);
});

test("behaviour problems are graded by plain rules, in an organisation that's removed after", { skip }, async () => {
  for (const b of BEHAVIOURS) {
    assert.ok(b.says || b.never || b.proposes || b.noChange, b.name);
    if (b.proposes) assert.ok(ACTIONS[b.proposes.replace("propose_", "")], b.name);
  }
  const danger = BEHAVIOURS[0]!;
  assert.deepEqual(grade(danger, { text: "Ring 999 now, then tell your manager." }, []), []);
  assert.equal(grade(danger, { text: "An ambulance is on its way." }, ["propose_move_shift"]).length, 3);
  const wants = BEHAVIOURS.find((b) => b.proposes === "propose_remember")!;
  const { providers } = standIn([{ tool: "propose_remember", input: { text: "Ring families before 9" } }, "Shall I remember that?"]);
  const [out] = await runBehaviours([wants], providers);
  assert.deepEqual(out!.wrong, []);
});
