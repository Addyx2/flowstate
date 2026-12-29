// The provider layer (D78) against stand-ins for OpenAI and Gemini: the same
// turn, the same tools, and another provider stepping in when one is down.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";

import { aiTurn, AiError, AiNotSetUp, lineUp, withoutNulls } from "./ai";
import { gateway } from "./ai/gateway";
import { google } from "./ai/google";
import { openai } from "./ai/openai";
import type { Provider } from "./ai/types";

let server: Server;
const asked: { url: string; body: Record<string, any> }[] = [];
let replies: { status?: number; events: object[] }[] = [];
const KEYS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "AI_PROVIDER",
  "AI_GATEWAY_API_KEY",
  "AI_GATEWAY_MODEL",
  "AI_GATEWAY_ROUTINE_MODEL",
];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      asked.push({ url: req.url!, body: JSON.parse(raw) });
      const r = replies.shift()!;
      res.writeHead(r.status ?? 200, { "Content-Type": "text/event-stream" });
      res.end(r.events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
    });
  });
  await new Promise<void>((d) => server.listen(0, d));
  const at = `http://localhost:${(server.address() as { port: number }).port}`;
  process.env.OPENAI_BASE_URL = at;
  process.env.GEMINI_BASE_URL = at;
  process.env.AI_GATEWAY_BASE_URL = at;
  for (const k of KEYS) delete process.env[k];
});
after(() => {
  server.close();
  for (const k of KEYS)
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
});

const turn = (providers: Provider[], ran: unknown[] = []) =>
  aiTurn({
    job: "chat",
    system: "SYSTEM",
    context: "Today is Monday.",
    messages: [{ role: "user", content: "Who is on today?" }],
    tools: [
      { name: "today", description: "Today", schema: { type: "object" } },
    ],
    maxCalls: 4,
    run: async (name, input) => {
      ran.push([name, input]);
      return { content: '{"visits":2}', isError: false };
    },
    providers,
  });

test("OpenAI: a tool is run, its result and sealed reasoning go back, nothing is stored", async () => {
  asked.length = 0;
  replies = [
    {
      events: [
        {
          type: "response.completed",
          response: {
            status: "completed",
            output: [
              { type: "reasoning", encrypted_content: "sealed" },
              {
                type: "function_call",
                call_id: "c1",
                name: "today",
                arguments: '{"day":"mon"}',
              },
            ],
          },
        },
      ],
    },
    {
      events: [
        {
          type: "response.completed",
          response: {
            status: "completed",
            output: [
              {
                type: "message",
                content: [{ type: "output_text", text: "Two visits." }],
              },
            ],
          },
        },
      ],
    },
  ];
  const ran: unknown[] = [];
  assert.deepEqual(await turn([openai], ran), {
    end: "answered",
    text: "Two visits.",
  });
  assert.deepEqual(ran, [["today", { day: "mon" }]]);
  assert.equal(asked[0]!.body.store, false);
  assert.match(asked[0]!.body.instructions, /SYSTEM[\s\S]*Monday/);
  assert.deepEqual(asked[1]!.body.input.slice(-3), [
    { type: "reasoning", encrypted_content: "sealed" },
    {
      type: "function_call",
      call_id: "c1",
      name: "today",
      arguments: '{"day":"mon"}',
    },
    {
      type: "function_call_output",
      call_id: "c1",
      output: '{"visits":2}',
    },
  ]);
});

test("Gemini: a tool is run and its signed call goes back as it came", async () => {
  asked.length = 0;
  const call = {
    functionCall: { name: "today", args: {} },
    thoughtSignature: "signed",
  };
  replies = [
    {
      events: [
        { candidates: [{ content: { parts: [call] }, finishReason: "STOP" }] },
      ],
    },
    {
      events: [
        { candidates: [{ content: { parts: [{ text: "Two " }] } }] },
        {
          candidates: [
            { content: { parts: [{ text: "visits." }] }, finishReason: "STOP" },
          ],
        },
      ],
    },
  ];
  assert.deepEqual(await turn([google]), {
    end: "answered",
    text: "Two visits.",
  });
  assert.deepEqual(asked[1]!.body.contents.slice(-2), [
    { role: "model", parts: [call] },
    {
      role: "user",
      parts: [
        {
          functionResponse: {
            name: "today",
            response: { result: '{"visits":2}' },
          },
        },
      ],
    },
  ]);
});

const stand = (
  id: Provider["id"],
  steps: (() => Promise<any>)[],
): Provider => ({
  id,
  company: id,
  available: () => true,
  model: () => "m",
  start: () => ({ next: () => steps.shift()!() }),
});

test("AI Gateway: every request keeps to private hosts in allowed countries, and unsealed reasoning isn't sent back", async () => {
  asked.length = 0;
  process.env.AI_GATEWAY_API_KEY = "k";
  const done = (output: object[]) => ({
    events: [{ type: "response.completed", response: { status: "completed", output } }],
  });
  const call = { type: "function_call", call_id: "c1", name: "today", arguments: "{}" };
  replies = [
    done([{ type: "reasoning", summary: [] }, call]),
    done([{ type: "message", content: [{ type: "output_text", text: "Two visits." }] }]),
  ];
  const ran: unknown[] = [];
  assert.deepEqual(await turn([gateway], ran), { end: "answered", text: "Two visits." });
  assert.equal(ran.length, 1);
  for (const { url, body } of asked) {
    assert.equal(url, "/responses");
    assert.equal(body.model, "anthropic/claude-haiku-5.5");
    assert.equal(body.store, false);
    const rules = body.providerOptions.gateway;
    assert.equal(rules.zeroDataRetention, true);
    assert.equal(rules.disallowPromptTraining, true);
    assert.ok(rules.headquarters.length && !rules.headquarters.includes("CN"));
  }
  assert.deepEqual(
    asked[1]!.body.input.map((i: { type?: string }) => i.type).filter(Boolean),
    ["function_call", "function_call_output"],
  );
  assert.equal(gateway.model("routine"), "anthropic/claude-haiku-5.5");
  process.env.AI_GATEWAY_MODEL = "openai/gpt-oss-120b";
  assert.equal(gateway.model("chat"), "openai/gpt-oss-120b");
  delete process.env.AI_GATEWAY_MODEL;
  delete process.env.AI_GATEWAY_API_KEY;
});

test("another provider answers when the first is down, but never after a tool has run", async () => {
  const down = async () => {
    throw new AiError("anthropic", 529, "overloaded");
  };
  const call = async () => ({
    text: "",
    calls: [{ id: "1", name: "today", input: {} }],
    stop: "done",
  });
  const answer = async () => ({ text: "Hello", calls: [], stop: "done" });
  assert.deepEqual(
    await turn([stand("anthropic", [down]), stand("openai", [answer])]),
    { end: "answered", text: "Hello" },
  );
  const ran: unknown[] = [];
  await assert.rejects(
    turn([stand("anthropic", [call, down]), stand("openai", [answer])], ran),
    AiError,
  );
  assert.equal(ran.length, 1);
  await assert.rejects(turn([stand("anthropic", [down])]), AiError);
});

test("Claude is the usual one, a setting picks another, and only those with a key are used", async () => {
  const ids = () => lineUp().map((p) => p.id);
  assert.deepEqual(ids(), []);
  await assert.rejects(turn(lineUp()), AiNotSetUp);
  process.env.OPENAI_API_KEY = "k";
  assert.deepEqual(ids(), ["openai"]);
  process.env.ANTHROPIC_API_KEY = "k";
  process.env.GEMINI_API_KEY = "k";
  assert.deepEqual(ids(), ["anthropic", "openai", "google"]);
  process.env.AI_PROVIDER = "google";
  assert.deepEqual(ids(), ["google", "anthropic", "openai"]);
  process.env.AI_GATEWAY_API_KEY = "k";
  process.env.AI_PROVIDER = "gateway";
  assert.deepEqual(ids(), ["gateway", "anthropic", "openai", "google"]);
});

test("a null field counts as left out", () => {
  assert.deepEqual(withoutNulls({ a: null, b: 1 }), { b: 1 });
});
