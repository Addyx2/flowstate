// The texting rules (D81), in an organisation of its own with a stand-in for Twilio.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import { careDetail } from "./care-detail";
import { provisionNumber } from "./pushbot-number";
import { handleInbound, sendReminders, startCampaign, textCarer } from "./pushbots";
import { senderFrom, senderProblem } from "./sender-id";
import { cantMakeIt, sendWaiting } from "./sms";
import { addDays, londonDay, londonTime } from "./time";

const skip = !process.env.DATABASE_URL;
const tag = `tx${Date.now().toString(36)}`;
const phone = "+447700900911";
const today = londonDay(new Date());
const at = (time: string, days = 0) => londonTime(addDays(today, days), time)!;

let server: Server;
let refuseNames = false;
const sent: Record<string, string>[] = [];
let bought = 0;
let agencyId = "";
let user: { id: string; agencyId: string; email: string };
let carerId = "";
let packageId = "";
let botId = "";

before(async () => {
  if (skip) return;
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const form = Object.fromEntries(new URLSearchParams(raw));
      const url = req.url ?? "";
      const reply = (status: number, body: unknown) => {
        res.statusCode = status;
        res.end(JSON.stringify(body));
      };
      if (url.includes("/Messages.json")) {
        if (refuseNames && !form.From?.startsWith("+"))
          return reply(400, { message: "Alphanumeric sender not allowed" });
        sent.push(form);
        return reply(201, { sid: `SM${sent.length}` });
      }
      if (url.includes("/AvailablePhoneNumbers/"))
        return reply(200, {
          available_phone_numbers: [{ phone_number: "+447700900990" }],
        });
      if (url.includes("/IncomingPhoneNumbers.json")) {
        bought++;
        return reply(201, { sid: `PN${tag}`, phone_number: "+447700900990" });
      }
      return reply(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.TWILIO_API_URL = `http://localhost:${(server.address() as AddressInfo).port}`;
  process.env.TWILIO_ACCOUNT_SID = "ACtest";
  process.env.TWILIO_AUTH_TOKEN = "test";
  process.env.TWILIO_BUNDLE_SID = "BUtest";
  delete process.env.RESEND_API_KEY;
  const agency = await prisma.agency.create({
    data: { name: "Northfield Home Care" },
  });
  agencyId = agency.id;
  const u = await prisma.user.create({
    data: {
      agencyId,
      email: `${tag}@example.test`,
      name: "Sam Office",
      role: "ADMIN",
      passwordHash: "x",
    },
  });
  user = { id: u.id, agencyId, email: u.email };
  carerId = (
    await prisma.carer.create({
      data: {
        agencyId,
        firstName: "Test",
        lastName: "Carer",
        phone,
        status: "ACTIVE",
        checks: {
          create: [
            { kind: "DBS", name: "Enhanced DBS", expiresAt: at("12:00", 400) },
            { kind: "RIGHT_TO_WORK", name: "Right to work" },
          ],
        },
      },
    })
  ).id;
  packageId = (
    await prisma.package.create({
      data: { agencyId, kind: "CARE_RECEIVER", name: "Elm Row" },
    })
  ).id;
  await prisma.teamMember.create({ data: { packageId, carerId } });
  botId = (
    await prisma.pushbot.create({ data: { agencyId, enabled: true } })
  ).id;
});
after(async () => {
  server?.close();
  if (agencyId) {
    await prisma.serviceKey.deleteMany({
      where: { name: { contains: tag } },
    });
    await prisma.agency.delete({ where: { id: agencyId } });
  }
  await prisma.$disconnect();
});

test("care details, sender names and can't-make-it are read from plain words", () => {
  assert.equal(careDetail("Please give her medication at 8"), "medication");
  assert.equal(careDetail("Can you start at 7.30 on Friday?"), null);
  assert.equal(careDetail("The key safe code hasn't changed"), null);
  assert.equal(senderFrom("Northfield Home Care"), "Northfield");
  assert.ok(senderProblem("HMRC", "Northfield Home Care"));
  assert.ok(senderProblem("Santander", "Northfield Home Care"));
  assert.equal(senderProblem("Northfield", "Northfield Home Care"), null);
  for (const t of ["I can't make it tomorrow", "Sorry can\u2019t do the morning", "I won't be able to work"])
    assert.ok(cantMakeIt(t), t);
  for (const t of ["Running late", "Can I swap Tuesday?"])
    assert.ok(!cantMakeIt(t), t);
});

test("a number is bought once, however many ask", { skip }, async () => {
  const results = await Promise.all([
    provisionNumber(botId),
    provisionNumber(botId),
  ]);
  assert.ok(results.some((r) => r.ok));
  assert.equal(bought, 1);
  const bot = await prisma.pushbot.findUniqueOrThrow({ where: { id: botId } });
  assert.equal(bot.number, "+447700900990");
  assert.equal(bot.numberStatus, "active");
});

test(
  "one reminder a day, from the organisation's name, or the number when a network refuses it",
  { skip },
  async () => {
    const make = (time: string, end: string, days: number) =>
      prisma.shift.create({
        data: {
          agencyId,
          packageId,
          carerId,
          status: "BOOKED",
          startAt: at(time, days),
          endAt: at(end, days),
        },
      });
    await make("09:00", "10:00", 1);
    await make("15:00", "16:00", 1);
    assert.equal(await sendReminders(at("12:00"), agencyId), 0, "too early");
    assert.equal(await sendReminders(at("18:00"), agencyId), 1);
    assert.equal(await sendReminders(at("18:15"), agencyId), 0, "only once");
    const text = sent.at(-1)!;
    assert.equal(text.From, "Northfield");
    assert.match(text.Body!, /2 visits, the first at 09:00/);
    assert.match(text.Body!, /can't make it, text 07700 900990/);

    refuseNames = true;
    await make("09:00", "10:00", 2);
    assert.equal(await sendReminders(at("18:00", 1), agencyId), 1);
    refuseNames = false;
    assert.equal(sent.at(-1)!.From, "+447700900990");
  },
);

test(
  "the office's text goes from the number, keeps care details out, and its answer goes back to whoever wrote it",
  { skip },
  async () => {
    const before = sent.length;
    const care = await textCarer(user, carerId, "Take her tablets", at("12:00"));
    assert.equal(care.ok, false);
    assert.equal(sent.length, before);
    assert.equal(
      (await textCarer(user, carerId, "Can you start at 7.30?", at("12:00"))).ok,
      true,
    );
    assert.equal(sent.at(-1)!.From, "+447700900990");
    assert.match(
      (await handleInbound(botId, phone, "Yes that's fine", null))!,
      /passed that on to Sam/,
    );
    const item = await prisma.inboxItem.findFirstOrThrow({
      where: { agencyId, key: `text:${phone}` },
    });
    assert.equal(item.userId, user.id);
    assert.match(item.body, /Yes that's fine/);

    await handleInbound(botId, phone, "Her insulin is finished", null);
    const kept = await prisma.smsMessage.findFirstOrThrow({
      where: { agencyId, direction: "IN" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(!kept.body.includes("insulin"), "care details aren't kept");
  },
);

test("outside 8am to 8pm a text waits, and a campaign starts at 8am", { skip }, async () => {
  const before = sent.length;
  const r = await textCarer(user, carerId, "Are you free on Sunday?", at("22:00"));
  assert.ok(r.ok && /8am/.test(r.message));
  assert.equal(sent.length, before);
  assert.equal(await sendWaiting(at("23:00"), agencyId), 0);
  assert.equal(await sendWaiting(at("08:05", 1), agencyId), 1);
  assert.equal(await sendWaiting(at("08:05", 1), agencyId), 0, "only once");

  const open = await prisma.shift.create({
    data: {
      agencyId,
      packageId,
      status: "OPEN",
      startAt: at("12:00", 5),
      endAt: at("13:00", 5),
    },
  });
  const started = await startCampaign(agencyId, open.id, user, at("21:00"));
  assert.ok(started.ok);
  assert.equal(started.offered, 0);
  assert.equal(started.from?.getTime(), at("08:00", 1).getTime());
});

test("can't make it: nothing changes until YES and the code, then it's a request", { skip }, async () => {
  const answer = (await handleInbound(botId, phone, "I can't make it tomorrow", null))!;
  const code = /YES (\d{4})/.exec(answer)?.[1];
  assert.ok(code, answer);
  const requests = () =>
    prisma.shiftRequest.count({ where: { agencyId, kind: "SWAP" } });
  await handleInbound(botId, phone, "YES", null);
  assert.equal(await requests(), 0, "a bare YES asks for nothing");
  assert.match((await handleInbound(botId, phone, `YES ${code}`, null))!, /has your request/);
  const n = await requests();
  assert.ok(n > 0);
  await handleInbound(botId, phone, `YES ${code}`, null);
  assert.equal(await requests(), n, "the code works once");
  assert.equal(
    await prisma.shift.count({ where: { agencyId, carerId, status: "BOOKED" } }),
    3,
    "still booked until the office says",
  );
});
