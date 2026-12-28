// Each admin's own demo (D84): made-up, theirs alone, and it reaches nobody.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import { openDemo, restartDemo } from "./demo";
import { textingFrom } from "./demo/is";
import { sendEmail } from "./email";
import { provisionNumber } from "./pushbot-number";
import { handleInbound, startCampaign } from "./pushbots";
import { sendText } from "./sms";

const skip = !process.env.DATABASE_URL;
const tag = `dm${Date.now().toString(36)}`;
let server: Server;
let calls = 0;
let agencyId = "";
let owner: { id: string; name: string; sessionVersion: number };

before(async () => {
  if (skip) return;
  server = createServer((_req, res) => {
    calls++;
    res.end("{}");
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.TWILIO_API_URL = `http://localhost:${(server.address() as AddressInfo).port}`;
  process.env.TWILIO_ACCOUNT_SID = "ACtest";
  process.env.TWILIO_AUTH_TOKEN = "test";
  process.env.RESEND_API_KEY = "test";
  agencyId = (await prisma.agency.create({ data: { name: `Real ${tag}` } })).id;
  owner = await prisma.user.create({
    data: { agencyId, email: `${tag}@example.test`, name: "Real Admin", role: "ADMIN", sessionVersion: 3 },
  });
});
after(async () => {
  server?.close();
  if (agencyId) await prisma.agency.delete({ where: { id: agencyId } });
  await prisma.$disconnect();
});

test("a demo is its owner's alone, is filled, and nothing in it reaches anyone", { skip }, async () => {
  const [one, two] = await Promise.all([openDemo(owner), openDemo(owner).catch(() => null)]);
  if (two) assert.equal(one.id, two.id, "pressing twice makes one");
  assert.equal(one.sessionVersion, 3);
  const demo = await prisma.agency.findUniqueOrThrow({ where: { demoForId: owner.id }, include: { pushbot: true, users: true } });
  assert.ok(demo.users.every((u) => !u.passwordHash && u.email.endsWith("@demo.invalid")));
  assert.equal(await prisma.carer.count({ where: { agencyId } }), 0, "their real organisation is untouched");
  assert.equal(await prisma.carer.count({ where: { agencyId: demo.id } }), 8);
  const late = new Date("2026-06-10T23:00:00Z");
  assert.equal((await textingFrom(demo.id, late)).getTime(), late.getTime());
  assert.equal(await sendText({ agencyId: demo.id, to: "+447700900100", body: "Hello" }, late), "SENT");
  assert.equal((await provisionNumber(demo.pushbot!.id)).ok, false);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => { calls++; return new Response("{}"); }) as typeof fetch;
  assert.equal((await sendEmail({ to: "someone@example.test", subject: "x", text: "x", agencyId: demo.id })).delivered, false);
  globalThis.fetch = realFetch;

  // The whole story with "Reply as": offer an open shift, answer as the carer, see it booked.
  const open = await prisma.shift.findMany({ where: { agencyId: demo.id, status: "OPEN", startAt: { gt: new Date(Date.now() + 3 * 3_600_000) } }, orderBy: { startAt: "asc" } });
  let offer = null;
  for (const s of open) {
    const r = await startCampaign(demo.id, s.id, { id: one.id, email: "you@demo.invalid", agencyId: demo.id });
    if (r.ok && r.offered) {
      offer = await prisma.shiftOffer.findFirstOrThrow({ where: { shiftId: s.id, status: "OFFERED" }, include: { carer: true } });
      break;
    }
  }
  assert.ok(offer, "an open shift can be offered");
  assert.match((await handleInbound(demo.pushbot!.id, offer.carer.phone!, `YES ${offer.code}`, null))!, /You're booked/);
  assert.equal(calls, 0, "nothing left Flowstate");

  const again = await restartDemo(owner);
  assert.notEqual(again.id, one.id);
  assert.equal(await prisma.agency.count({ where: { demoForId: owner.id } }), 1);
});
