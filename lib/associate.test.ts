// Needs the demo database (DATABASE_URL). No API call: a stand-in replays model turns.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { anthropicWith, type AnthropicClient } from "./ai/anthropic";
import { callContext, runAssist } from "./assist";
import { sendMessage } from "./assist-chats";
import {
  evaluateWatch,
  rapportScore,
  runDue,
  runRoutine,
  checkWatches,
} from "./associate";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

type Req = {
  messages: { role: string; content: unknown }[];
  tools: { name: string }[];
};
function fakeClient(turns: ((req: Req) => object)[]) {
  const seen: Req[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream: (req: Req) => {
          seen.push(JSON.parse(JSON.stringify(req)));
          const t = turns[i++];
          if (!t) throw new Error("no more turns");
          const out = t(req);
          return { finalMessage: async () => out };
        },
      },
    },
  } as unknown as AnthropicClient;
  return { providers: [anthropicWith(client)], seen };
}
const say = (text: string) => () => ({
  stop_reason: "end_turn",
  content: [{ type: "text", text }],
});
const admin = () =>
  prisma.user.findFirstOrThrow({ where: { email: "admin@flowstate.demo" } });

test("routines are read-only and rules only narrow", () => {
  const ctx = callContext("Monday", {
    readOnly: true,
    rules: ["  Offer shifts to the team first ", ""],
  });
  assert.match(ctx, /scheduled routine/);
  assert.match(ctx, /- Offer shifts to the team first$/m);
  assert.match(ctx, /never allow anything/);
  assert.equal(callContext("Monday"), "Today is Monday.");
});

test(
  "a read-only run offers no write tools and refuses one if called",
  { skip },
  async () => {
    const u = await admin();
    const { providers, seen } = fakeClient([
      () => ({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "t1",
            name: "propose_cancel_shift",
            input: { shiftId: "x", by: "AGENCY" },
          },
        ],
      }),
      say("I can only suggest that."),
    ]);
    const reply = await runAssist(
      u.agencyId,
      u.id,
      [{ role: "user", text: "cancel it" }],
      providers,
      { readOnly: true },
    );
    assert.ok(seen[0]!.tools.every((t) => !t.name.startsWith("propose_")));
    assert.equal(reply.proposals.length, 0);
    const result = (
      seen[1]!.messages.at(-1)!.content as { is_error?: boolean }[]
    )[0]!;
    assert.equal(result.is_error, true);
  },
);

test("your rules go with your chats", { skip }, async () => {
  const u = await admin();
  const rule = await prisma.directive.create({
    data: {
      agencyId: u.agencyId,
      userId: u.id,
      kind: "RULE",
      text: "Always name the Package first",
    },
  });
  const { providers, seen } = fakeClient([say("ok")]);
  const chat = await sendMessage(u, null, "hello", providers);
  const system = seen[0]!.messages.find((m) => m.role === "system")!
    .content as string;
  assert.match(system, /Always name the Package first/);
  await prisma.assistConversation.delete({ where: { id: chat.id } });
  await prisma.directive.delete({ where: { id: rule.id } });
});

test(
  "a due routine runs once, read-only, and is saved as a chat",
  { skip },
  async () => {
    const u = await admin();
    const now = new Date();
    const routine = await prisma.routine.create({
      data: {
        agencyId: u.agencyId,
        userId: u.id,
        name: "Test briefing",
        prompt: "What needs me?",
        cadence: "DAILY",
        time: "07:30",
        emailResult: false,
        nextRunAt: new Date(now.getTime() - 60_000),
      },
    });
    const { providers, seen } = fakeClient([
      say("Two open shifts."),
      say("should not run twice"),
    ]);
    const first = await runDue({ now, providers, limit: 50 });
    assert.ok(first.ran.some((r) => r.id === routine.id && r.ok));
    assert.ok(
      seen[0]!.tools.every((t) => !t.name.startsWith("propose_")),
      "routines get read tools only",
    );
    const after1 = await prisma.routine.findUniqueOrThrow({
      where: { id: routine.id },
    });
    assert.equal(after1.lastStatus, "OK");
    assert.ok(after1.nextRunAt > now, "moved to the next run");
    const chat = await prisma.assistConversation.findUniqueOrThrow({
      where: { id: after1.lastChatId! },
    });
    assert.match(chat.title, /^Test briefing · /);
    // Not due any more: a second call at the same moment doesn't run it again.
    const second = await runDue({ now, providers, limit: 50 });
    assert.ok(!second.ran.some((r) => r.id === routine.id));
    await prisma.roundEntry.deleteMany({
      where: { userId: u.id, chatId: chat.id },
    });
    await prisma.assistConversation.delete({ where: { id: chat.id } });
    await prisma.routine.delete({ where: { id: routine.id } });
  },
);

test("a routine whose owner lost access pauses itself", { skip }, async () => {
  const u = await admin();
  const carerUser = await prisma.user.findFirst({
    where: { agencyId: u.agencyId, role: "CARER" },
  });
  if (!carerUser) return;
  const r = await prisma.routine.create({
    data: {
      agencyId: u.agencyId,
      userId: carerUser.id,
      name: "x",
      prompt: "y",
      cadence: "DAILY",
      time: "07:30",
      nextRunAt: new Date(),
    },
  });
  const res = await runRoutine(r.id, "manual");
  assert.equal(res.ok, false);
  assert.equal(
    (await prisma.routine.findUniqueOrThrow({ where: { id: r.id } })).enabled,
    false,
  );
  await prisma.routine.delete({ where: { id: r.id } });
});

test("watches fire on plain rules, once", { skip }, async () => {
  const u = await admin();
  const now = new Date();
  const base = {
    agencyId: u.agencyId,
    userId: u.id,
    kind: "WATCH",
    text: "test",
  };

  // A shift still open 3 hours before it starts.
  const pkg = await prisma.package.findFirstOrThrow({
    where: { agencyId: u.agencyId, name: "Mrs A." },
  });
  const start = new Date(now.getTime() + 3 * 3_600_000);
  const shift = await prisma.shift.create({
    data: {
      agencyId: u.agencyId,
      packageId: pkg.id,
      startAt: start,
      endAt: new Date(start.getTime() + 3_600_000),
      status: "OPEN",
    },
  });
  const open = await prisma.directive.create({
    data: { ...base, watchType: "OPEN_SOON", packageId: pkg.id, value: 6 },
  });
  assert.match(
    (await evaluateWatch(open, now))!,
    /still open within 6 hours: Mrs A\./,
  );
  assert.equal(await evaluateWatch({ ...open, value: 1 }, now), null);

  // Rapport moved 10+ from where it was.
  const pair = await prisma.teamMember.findFirstOrThrow({
    where: { packageId: pkg.id },
  });
  const score = (await rapportScore(u.agencyId, pair.carerId, pkg.id, now))!
    .rapport.score;
  const up = {
    id: "x",
    agencyId: u.agencyId,
    watchType: "RAPPORT_UP",
    carerId: pair.carerId,
    packageId: pkg.id,
    value: score - 12,
  };
  assert.match(
    (await evaluateWatch(up, now))!,
    /has gone up: (still|now) [a-z ]+/,
  );
  assert.doesNotMatch(
    (await evaluateWatch(up, now))!,
    /\d+ \(was/,
    "levels, never numbers",
  );
  assert.equal(
    await evaluateWatch({ ...up, value: score - 5 }, now),
    null,
    "a small move doesn't count",
  );
  assert.equal(
    (await evaluateWatch(
      { ...up, watchType: "RAPPORT_DOWN", value: score + 12 },
      now,
    )) !== null,
    true,
  );

  // It fires once.
  const firstRound = await checkWatches(now);
  assert.ok(firstRound.includes(open.id));
  assert.equal(
    (await prisma.directive.findUniqueOrThrow({ where: { id: open.id } }))
      .status,
    "TRIGGERED",
  );
  assert.ok(!(await checkWatches(now)).includes(open.id));

  // Its Rounds history entry (D74) is this test's too.
  await prisma.roundEntry.deleteMany({
    where: { userId: u.id, kind: "WATCH", title: "Test", createdAt: now },
  });
  await prisma.directive.delete({ where: { id: open.id } });
  await prisma.shift.delete({ where: { id: shift.id } });
});
