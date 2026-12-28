// Credits and usage limits (D65), against a stand-in for Aultrum ID's
// Allowance on the demo database (DATABASE_URL). Uses its own organisation, so
// it only reads and deletes what it made.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  spend,
  spent,
  textParts,
} from "./credits";
import { handleInbound } from "./pushbots";
import { sendText } from "./sms";

const skip = !process.env.DATABASE_URL;
const read = (req: IncomingMessage) =>
  new Promise<string>((done) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => done(raw));
  });

let aid: Server;
let mode: "ok" | "refuse" | "down" = "ok";
const spends: {
  orgId: string;
  action: string;
  quantity: number;
  key: string;
}[] = [];
let agencyId = "";
let pushbotId = "";

before(async () => {
  aid = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url?.startsWith("/api/v1/allowance?")) {
      if (mode === "down") {
        res.statusCode = 503;
        return res.end("{}");
      }
      return res.end(
        JSON.stringify({
          enforced: true,
          covered: true,
          autoTopUp: false,
          balance: mode === "refuse" ? 0 : 7,
          prices: [
            { action: "assist_turn", credits: 5 },
            { action: "sms_out", credits: 5 },
          ],
        }),
      );
    }
    if (req.method === "POST" && req.url === "/api/v1/allowance/spend") {
      spends.push(JSON.parse(await read(req)));
      if (mode === "down") {
        res.statusCode = 503;
        return res.end("{}");
      }
      if (mode === "refuse") {
        res.statusCode = 402;
        return res.end(
          JSON.stringify({
            ok: false,
            reason: "empty",
            message: "Your Allowance has run out of credits.",
          }),
        );
      }
      return res.end(
        JSON.stringify({ ok: true, enforced: true, charged: 5, balance: 100 }),
      );
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise<void>((d) => aid.listen(0, d));
  process.env.AULTRUM_ID_URL = `http://localhost:${(aid.address() as { port: number }).port}`;
  process.env.AULTRUM_ID_CLIENT_SECRET = "test-secret";
  process.env.TWILIO_ACCOUNT_SID = `AC${"0".repeat(32)}`;
  process.env.TWILIO_AUTH_TOKEN = "t";
  process.env.FLOWSTATE_LIMIT_ASSIST_PER_PERSON = "2";
  if (skip) return;
  agencyId = (
    await prisma.agency.create({ data: { name: `Credits test ${Date.now()}` } })
  ).id;
  pushbotId = (
    await prisma.pushbot.create({ data: { agencyId, number: "+447700900999" } })
  ).id;
});

after(async () => {
  aid?.close();
  if (agencyId) await prisma.agency.delete({ where: { id: agencyId } });
  await prisma.$disconnect();
});

test("long texts are charged by part", () => {
  assert.equal(textParts("x".repeat(160)), 1);
  assert.equal(textParts("x".repeat(161)), 2);
  assert.equal(textParts("x".repeat(307)), 3);
});

test(
  "spent() asks and takes nothing; spend() charges once it's done; neither blocks when Aultrum ID is down",
  { skip },
  async () => {
    mode = "ok";
    assert.equal(await spent(agencyId, "assist_turn"), null);
    assert.equal(spends.length, 0, "asking costs nothing");
    await spend(agencyId, "assist_turn", 1, "k1");
    assert.equal(
      spends.at(-1)?.key,
      `${agencyId}:k1`,
      "keys are per organisation, so a retry is charged once",
    );
    assert.equal(
      (await spent(agencyId, "sms_out", 2))?.reason,
      "empty",
      "two parts cost more than is left",
    );
    mode = "refuse";
    assert.equal((await spent(agencyId, "assist_turn"))?.reason, "empty");
    await spend(agencyId, "assist_turn");
    mode = "down";
    assert.equal(await spent(agencyId, "assist_turn"), null);
    await spend(agencyId, "assist_turn");
    const outcomes = (
      await prisma.creditUse.findMany({
        where: { agencyId },
        orderBy: { createdAt: "asc" },
      })
    ).map((u) => u.outcome);
    assert.deepEqual(outcomes, [
      "CHARGED",
      "REFUSED",
      "REFUSED",
      "UNPAID",
      "UNREACHABLE",
    ]);
  },
);

test("Assist stops at a person's daily limit", { skip }, async () => {
  mode = "ok";
  const userId = `credits-user-${Date.now()}`;
  for (let i = 0; i < 2; i++) {
    assert.equal(await spent(agencyId, "assist_turn", 1, userId), null);
    await spend(agencyId, "assist_turn", 1, undefined, userId);
  }
  assert.equal(
    (await spent(agencyId, "assist_turn", 1, userId))?.reason,
    "limit",
  );
  assert.equal(
    await spent(agencyId, "assist_turn", 1, `${userId}-2`),
    null,
    "someone else can still ask",
  );
});

test(
  "no credits: a text isn't sent, but a text received is still answered",
  { skip },
  async () => {
    mode = "refuse";
    assert.equal(
      await sendText(
        { agencyId, to: "+447700900123", body: "Test offer" },
        new Date("2026-06-10T12:00:00Z"), // in texting hours
      ),
      "NO_CREDIT",
    );
    const reply = await handleInbound(
      pushbotId,
      "+447700900555",
      "I need an ambulance",
      "SMtest1",
    );
    assert.ok(
      reply && /999/.test(reply),
      "an emergency is answered whatever the credits",
    );
    assert.ok(
      spends.some(
        (s) => s.action === "sms_in" && s.key === `${agencyId}:SMtest1`,
      ),
      "the text received was charged",
    );
  },
);
