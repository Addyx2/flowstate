// Efficiency, character and the chat controls. No API call: a stand-in answers.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { BEHAVIOURS, grade } from "../evals/behaviour";
import { runBehaviours } from "../evals/run";
import { ACTIONS } from "./actions";
import type { Provider } from "./ai";
import { anthropicWith, type AnthropicClient } from "./ai/anthropic";
import { callContext } from "./assist";
import { AnswerUsed, chatView, sendMessage, Stopped } from "./assist-chats";
import { CHARACTER, ETHICS } from "./character";
import { prisma } from "./db";
import { FIELDS, readEmpathy, readVisits } from "./efficiency";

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

test("every field says why, where from and what it can't tell you", () => {
  for (const f of FIELDS) assert.ok(f.why && f.limits && f.sources.length && f.sources.every((s) => s.url.startsWith("https://")), f.name);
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
