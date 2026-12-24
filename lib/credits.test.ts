// Credits and usage limits (D65), against a stand-in for Aultrum ID's
// Allowance on the demo database (DATABASE_URL). Uses its own organisation, so
// it only reads and deletes what it made.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  chargeAssist,
  CreditsRefused,
  spendCredits,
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
  "a spend is charged, refused when the Allowance is empty, and never blocks when Aultrum ID is down",
  { skip },
  async () => {
    mode = "ok";
    assert.deepEqual(await spendCredits(agencyId, "assist_turn", 1, "k1"), {
      ok: true,
      enforced: true,
    });
    assert.equal(
      spends.at(-1)?.key,
      `${agencyId}:k1`,
      "keys are per organisation, so a retry is charged once",
    );
    mode = "refuse";
    const refused = await spendCredits(agencyId, "assist_turn");
    assert.equal(refused.ok, false);
    mode = "down";
    assert.deepEqual(await spendCredits(agencyId, "assist_turn"), {
      ok: true,
      enforced: false,
    });
    const outcomes = (
      await prisma.creditUse.findMany({
        where: { agencyId },
        orderBy: { createdAt: "asc" },
      })
    ).map((u) => u.outcome);
    assert.deepEqual(outcomes, ["CHARGED", "REFUSED", "UNREACHABLE"]);
  },
);

test(
  "Assist stops at a person's daily limit, and when credits run out",
  { skip },
  async () => {
    mode = "ok";
    const userId = `credits-user-${Date.now()}`;
    await chargeAssist(agencyId, userId);
    await chargeAssist(agencyId, userId);
    await assert.rejects(
      chargeAssist(agencyId, userId),
      (e) => e instanceof CreditsRefused && e.reason === "limit",
    );
    mode = "refuse";
    await assert.rejects(
      chargeAssist(agencyId, `${userId}-2`),
      (e) => e instanceof CreditsRefused && e.reason === "empty",
    );
  },
);

test(
  "no credits: a text isn't sent, but a text received is still answered",
  { skip },
  async () => {
    mode = "refuse";
    assert.equal(
      await sendText({ agencyId, to: "+447700900123", body: "Test offer" }),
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
