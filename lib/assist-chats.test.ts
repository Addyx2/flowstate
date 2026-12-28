// Needs the demo database (DATABASE_URL). No API call: a stand-in replays model turns.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { anthropicWith, type AnthropicClient } from "./ai/anthropic";
import {
  ChatNotFound,
  chatView,
  deleteChat,
  KEEP_DAYS,
  listChats,
  pinChat,
  sendMessage,
  titleFrom,
} from "./assist-chats";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

type Req = { messages: { role: string; content: unknown }[] };
function fakeClient(turns: ((req: Req) => object)[]) {
  const seen: Req[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream: (req: Req) => {
          seen.push(JSON.parse(JSON.stringify(req)));
          const next = turns[i++];
          if (!next) throw new Error("no more turns");
          const out = next(req);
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

test("titles come from the first message", () => {
  assert.equal(
    titleFrom("  Who is   free tomorrow?\n"),
    "Who is free tomorrow?",
  );
  assert.equal(titleFrom("x".repeat(80)).length, 58);
  assert.equal(titleFrom("   "), "New chat");
});

test(
  "a chat is saved on the server, carries on, and is private to its owner",
  { skip },
  async () => {
    const me = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const other = await prisma.user.findFirstOrThrow({
      where: { email: "coordinator@flowstate.demo" },
    });
    const { providers, seen } = fakeClient([
      say("Three shifts are open."),
      say("Sarah is free."),
    ]);

    const first = await sendMessage(
      me,
      null,
      "What's open this weekend?",
      providers,
    );
    assert.equal(first.title, "What's open this weekend?");
    assert.deepEqual(
      first.turns.map((t) => [t.role, t.text]),
      [
        ["user", "What's open this weekend?"],
        ["assistant", "Three shifts are open."],
      ],
    );

    const second = await sendMessage(me, first.id, "Who could cover?", providers);
    assert.equal(second.turns.length, 4);
    // The model saw the earlier turns from the server's copy, not the browser's.
    const sent = seen[1]!.messages
      .filter((m) => m.role !== "system")
      .map((m) => [m.role, m.content]);
    assert.deepEqual(sent, [
      ["user", "What's open this weekend?"],
      ["assistant", "Three shifts are open."],
      ["user", "Who could cover?"],
    ]);

    // Someone else can't read it, write to it, pin it or delete it.
    assert.equal(await chatView(other, first.id), null);
    await assert.rejects(
      sendMessage(other, first.id, "hi", providers),
      ChatNotFound,
    );
    assert.equal(await pinChat(other, first.id, true), false);
    assert.equal(await deleteChat(other, first.id), false);
    assert.ok(!(await listChats(other)).some((c) => c.id === first.id));
    assert.ok((await listChats(me)).some((c) => c.id === first.id));

    assert.equal(await deleteChat(me, first.id), true);
    assert.equal(await chatView(me, first.id), null);
  },
);

test("a failed answer saves nothing", { skip }, async () => {
  const me = await prisma.user.findFirstOrThrow({
    where: { email: "admin@flowstate.demo" },
  });
  // A message no other test sends, so tests running alongside can't affect the check.
  const message = `failed-answer test ${Date.now()} ${Math.random()}`;
  const { providers } = fakeClient([]); // throws on the first call
  await assert.rejects(sendMessage(me, null, message, providers));
  assert.equal(
    await prisma.assistConversation.count({
      where: { userId: me.id, title: message },
    }),
    0,
  );
});

test(
  "a proposal's state is read live from what happened to it",
  { skip },
  async () => {
    const me = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const req = await prisma.shiftRequest.findFirst({
      where: { agencyId: me.agencyId, status: "PENDING" },
    });
    if (!req) return; // demo data without a waiting request
    const { providers } = fakeClient([
      () => ({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "t1",
            name: "propose_decide_request",
            input: { requestId: req.id, approve: false },
          },
        ],
      }),
      say("I've proposed declining it."),
    ]);
    const chat = await sendMessage(me, null, "Decline that request", providers);
    const proposal = chat.turns[1]!.proposals![0]!;
    assert.equal(proposal.state, "pending");
    const action = await prisma.assistAction.findUniqueOrThrow({
      where: { id: proposal.id },
    });
    assert.equal(action.conversationId, chat.id);
    await prisma.assistAction.update({
      where: { id: proposal.id },
      data: { status: "DECLINED" },
    });
    assert.equal(
      (await chatView(me, chat.id))!.turns[1]!.proposals![0]!.state,
      "declined",
    );
    await deleteChat(me, chat.id);
    await prisma.assistAction.delete({ where: { id: proposal.id } });
  },
);

test(`chats unused for ${KEEP_DAYS} days are deleted`, { skip }, async () => {
  const me = await prisma.user.findFirstOrThrow({
    where: { email: "admin@flowstate.demo" },
  });
  // Made old, rather than moving the clock forward: that would make every
  // chat look old and delete other tests' chats mid-run.
  const old = await prisma.assistConversation.create({
    data: { agencyId: me.agencyId, userId: me.id, title: "Old", turns: [] },
  });
  const fresh = await prisma.assistConversation.create({
    data: { agencyId: me.agencyId, userId: me.id, title: "Fresh", turns: [] },
  });
  await prisma.$executeRaw`UPDATE "AssistConversation" SET "updatedAt" = ${new Date(Date.now() - (KEEP_DAYS + 1) * 86_400_000)} WHERE id = ${old.id}`;
  const listed = await listChats(me);
  assert.ok(!listed.some((c) => c.id === old.id));
  assert.equal(
    await prisma.assistConversation.count({ where: { id: old.id } }),
    0,
  );
  assert.ok(
    listed.some((c) => c.id === fresh.id),
    "recent chats are kept",
  );
  await prisma.assistConversation.delete({ where: { id: fresh.id } });
});
