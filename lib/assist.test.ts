// Needs the demo database (DATABASE_URL). No API call: a stand-in replays model turns.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { anthropicWith, type AnthropicClient } from "./ai/anthropic";
import {
  ASSOCIATE_ROLE,
  callContext,
  executeAction,
  runAssist,
  toolDefinitions,
} from "./assist";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

function fakeClient(
  turns: ((req: {
    messages: { role: string; content: unknown }[];
  }) => object)[],
) {
  const seen: {
    messages: { role: string; content: unknown }[];
    model: string;
  }[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream: (req: {
          messages: { role: string; content: unknown }[];
          model: string;
        }) => {
          seen.push(JSON.parse(JSON.stringify(req)));
          const out = turns[i++]!(req);
          return { finalMessage: async () => out };
        },
      },
    },
  } as unknown as AnthropicClient;
  return { providers: [anthropicWith(client)], seen };
}

const toolUse = (id: string, name: string, input: object) => ({
  type: "tool_use",
  id,
  name,
  input,
});

test("tool definitions are strict-ready", () => {
  for (const t of toolDefinitions)
    assert.equal(
      (t.schema as { additionalProperties?: boolean })
        .additionalProperties,
      false,
      t.name,
    );
});

test(
  "Assist looks up, proposes, and changes nothing until confirmed",
  { skip },
  async () => {
    const user = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    // Its own open shift at a quiet time, so the test doesn't depend on the demo rota.
    const pkg = await prisma.package.findFirstOrThrow({
      where: { agencyId: user.agencyId, name: "Mrs A." },
    });
    const start = new Date(Date.now() + 20 * 86_400_000);
    start.setHours(13, 0, 0, 0);
    const open = await prisma.shift.create({
      data: {
        agencyId: user.agencyId,
        packageId: pkg.id,
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        status: "OPEN",
      },
    });
    const { providers, seen } = fakeClient([
      () => ({
        stop_reason: "tool_use",
        content: [
          { type: "text", text: "Let me look." },
          toolUse("t1", "list_open_shifts", {}),
          toolUse("t2", "suggest_carers", { shiftId: open.id }),
        ],
      }),
      (req) => {
        const results = req.messages.at(-1)!.content as { content: string }[];
        const suggestions = JSON.parse(results[1]!.content) as {
          carerId: string;
          blockers: string[];
        }[];
        const pick = suggestions.find((s) => !s.blockers.length)!;
        return {
          stop_reason: "tool_use",
          content: [
            toolUse("t3", "propose_book_shift", {
              shiftId: open.id,
              carerId: pick.carerId,
            }),
            toolUse("t4", "propose_book_shift", { shiftId: "nope" }),
          ],
        };
      },
      () => ({
        stop_reason: "end_turn",
        content: [
          {
            type: "text",
            text: "I've proposed a booking. Confirm it to go ahead.",
          },
        ],
      }),
    ]);

    const reply = await runAssist(
      user.agencyId,
      user.id,
      [{ role: "user", text: "Fill the next open shift" }],
      providers,
    );
    assert.equal(reply.proposals.length, 1);
    assert.match(reply.proposals[0]!.summary, /^Book .+ on /);
    assert.equal(seen[0]!.model, "claude-sonnet-5-6");
    // The bad call came back as an error result, not a proposal.
    const third = seen[2]!.messages.at(-1)!.content as { is_error?: boolean }[];
    assert.equal(third[1]!.is_error, true);
    // Nothing booked yet.
    assert.equal(
      (await prisma.shift.findUniqueOrThrow({ where: { id: open.id } })).status,
      "OPEN",
    );

    const action = await prisma.assistAction.findUniqueOrThrow({
      where: { id: reply.proposals[0]!.id },
    });
    const result = await executeAction(
      user.agencyId,
      user.id,
      action.tool,
      action.input as Record<string, unknown>,
    );
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(
      (await prisma.shift.findUniqueOrThrow({ where: { id: open.id } })).status,
      "BOOKED",
    );

    await prisma.shift.delete({ where: { id: open.id } });
    // Only this test's proposals: other tests run alongside and have their own.
    await prisma.assistAction.deleteMany({
      where: { id: { in: reply.proposals.map((p) => p.id) } },
    });
  },
);

test("a refusal ends the turn politely", { skip }, async () => {
  const user = await prisma.user.findFirstOrThrow({
    where: { email: "admin@flowstate.demo" },
  });
  const { providers } = fakeClient([
    () => ({ stop_reason: "refusal", content: [] }),
  ]);
  const reply = await runAssist(
    user.agencyId,
    user.id,
    [{ role: "user", text: "hello" }],
    providers,
  );
  assert.match(reply.text, /can't help/);
});

test("Associate chats carry the coordinator role; routines and Assist don't (D71)", () => {
  assert.ok(
    callContext("Thursday", { associate: true }).includes(ASSOCIATE_ROLE),
  );
  assert.ok(!callContext("Thursday", {}).includes(ASSOCIATE_ROLE));
  assert.ok(
    !callContext("Thursday", { associate: true, readOnly: true }).includes(
      ASSOCIATE_ROLE,
    ),
  );
});
