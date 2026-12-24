import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";

import { prisma } from "@/lib/db";

import { verifyElementsWebhook } from "./elements";
import { attention, describe, handleElementsWebhook } from "./elements-events";

const skip = !process.env.DATABASE_URL;

// A stand-in Elements console: publishes a throwaway key, so the real check runs.
let privateKey: KeyLike;
let origin = "";
const server = createServer();
before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const jwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: "test",
    alg: "RS256",
    use: "sig",
  };
  server.on("request", (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.ELEMENTS_URL = origin;
  process.env.APP_URL = "https://flowstate.test";
});
after(async () => {
  server.close();
  await prisma.$disconnect();
});

const sign = (
  body: string,
  opts: { audience?: string; issuer?: string } = {},
) =>
  new SignJWT({
    body_sha256: createHash("sha256").update(body).digest("base64url"),
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(opts.issuer ?? origin)
    .setAudience(opts.audience ?? "flowstate.test")
    .setIssuedAt()
    .sign(privateKey);

test("webhooks are accepted only when the console signed exactly this body", async () => {
  const body = JSON.stringify({ id: "e1", type: "gateway.message.left" });
  assert.equal(
    await verifyElementsWebhook(body, `Bearer ${await sign(body)}`),
    true,
  );
  assert.equal(
    await verifyElementsWebhook(
      body.replace("e1", "e2"),
      `Bearer ${await sign(body)}`,
    ),
    false,
    "changed on the way",
  );
  assert.equal(
    await verifyElementsWebhook(
      body,
      `Bearer ${await sign(body, { audience: "pleasant.test" })}`,
    ),
    false,
    "meant for someone else",
  );
  assert.equal(await verifyElementsWebhook(body, null), false);
});

test("what needs a person, and how each event reads", () => {
  assert.deepEqual(attention({ type: "gateway.absence.reported", data: {} }), {
    needsAttention: true,
    urgent: true,
  });
  assert.deepEqual(
    attention({ type: "gateway.handover.requested", data: { urgent: true } }),
    { needsAttention: true, urgent: true },
  );
  assert.deepEqual(attention({ type: "gateway.call.completed", data: {} }), {
    needsAttention: false,
    urgent: false,
  });
  assert.match(
    describe("gateway.absence.reported", {
      name: "Sarah Mensah",
      date: "Thu 3 Dec",
    }),
    /^Sarah Mensah can't make a shift on Thu 3 Dec\. Cover it/,
  );
  assert.match(
    describe("peak.reward.redeemed", {
      name: "Joy Adeleke",
      kind: "cash_out",
      amountPence: 1500,
    }),
    /approved a cash-out \(£15\.00\)\. Give it by hand/,
  );
  assert.match(
    describe("peak.reward.redeemed", {
      name: "Joy Adeleke",
      kind: "gem",
      issued: true,
      reward: "A week in Cornwall",
    }),
    /was given the Peak Gem A week in Cornwall/,
  );
  assert.match(
    describe("peak.reward.redeemed", {
      name: "Joy Adeleke",
      kind: "gem",
      issued: false,
      reward: "Fuel card",
    }),
    /traded Chorals for the Peak Gem Fuel card/,
  );
});

test(
  "events are kept once, for a known installation, and a closed call clears its hand-over",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = `t${Date.now().toString(36)}`;
    const installation = {
      id: `inst-${tag}`,
      module: "gateway",
      tenantId: agencyId,
    };
    const existing = await prisma.elementInstall.findUnique({
      where: { agencyId_module: { agencyId, module: "gateway" } },
    });
    const install =
      existing ??
      (await prisma.elementInstall.create({
        data: { agencyId, module: "gateway", installationId: installation.id },
      }));
    installation.id = install.installationId;
    const ids = [`${tag}-1`, `${tag}-2`, `${tag}-3`];
    try {
      assert.deepEqual(
        await handleElementsWebhook({
          id: ids[0]!,
          type: "gateway.handover.requested",
          installation,
          data: { name: "Helen A.", conversationId: `c-${tag}`, urgent: true },
        }),
        { ok: true },
      );
      assert.deepEqual(
        await handleElementsWebhook({
          id: ids[0]!,
          type: "gateway.handover.requested",
          installation,
          data: {},
        }),
        { ok: true, duplicate: true },
      );
      const waiting = await prisma.elementEvent.findUniqueOrThrow({
        where: { eventId: ids[0]! },
      });
      assert.equal(
        waiting.needsAttention && waiting.urgent && !waiting.resolvedAt,
        true,
      );
      await handleElementsWebhook({
        id: ids[1]!,
        type: "gateway.call.completed",
        installation,
        data: { conversationId: `c-${tag}` },
      });
      assert.equal(
        (
          await prisma.elementEvent.findUniqueOrThrow({
            where: { eventId: ids[0]! },
          })
        ).resolvedBy,
        "Closed in Gateway",
      );
      assert.deepEqual(
        await handleElementsWebhook({
          id: ids[2]!,
          type: "gateway.message.left",
          installation: { ...installation, id: "someone-else" },
          data: {},
        }),
        { ok: false, status: 404, error: "Unknown installation" },
      );
    } finally {
      await prisma.elementEvent.deleteMany({ where: { eventId: { in: ids } } });
      if (!existing)
        await prisma.elementInstall.delete({ where: { id: install.id } });
    }
  },
);
