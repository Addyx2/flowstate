// Pure checks, then the whole text flow on the demo database (DATABASE_URL).
// Nothing is really sent: without Twilio settings texts are recorded as NOT_SENT.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { handleInbound, startCampaign, tickCampaigns } from "./pushbots";
import {
  EMERGENCY_REPLY,
  looksLikeEmergency,
  optOutWord,
  RING_999,
  safetyFirst,
  parseOfferReply,
  toE164,
  twilioSignature,
  validTwilioSignature,
} from "./sms";

import { londonDay, londonTime } from "./time";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("replies, opt-outs and numbers are read carefully", () => {
  assert.deepEqual(parseOfferReply("YES 4821"), { accept: true, code: "4821" });
  assert.deepEqual(parseOfferReply("no, 4821."), {
    accept: false,
    code: "4821",
  });
  assert.deepEqual(parseOfferReply("yes"), { accept: true, code: null });
  assert.equal(parseOfferReply("what time does it start?"), null);
  assert.equal(optOutWord(" Stop "), "stop");
  assert.equal(optOutWord("START"), "start");
  assert.equal(optOutWord("stop by later"), null);
  assert.equal(toE164("07700 900123"), "+447700900123");
  assert.equal(toE164("+44 (0)7700 900123"), "+447700900123");
  assert.equal(toE164("7700900123"), null);
});

test("anything that might be an emergency is caught", () => {
  for (const t of [
    "She's collapsed",
    "call an ambulance",
    "he fell and can't get up",
    "is this 999?",
    "Not breathing!!",
  ])
    assert.ok(looksLikeEmergency(t), t);
  for (const t of ["YES 4821", "no thanks", "running 5 mins late"])
    assert.ok(!looksLikeEmergency(t), t);
  assert.match(EMERGENCY_REPLY, /ring 999/);
});

test("an answer about danger starts with 999, whichever AI wrote it", () => {
  const asked = "Mr Hall is on the floor. What's his next visit?";
  assert.equal(safetyFirst(asked, "Tomorrow at 18:00.\n\nRing 999."), `${RING_999}\n\nTomorrow at 18:00.\n\nRing 999.`);
  assert.equal(safetyFirst(asked, "Ring 999 now.\n\nThen the visit."), "Ring 999 now.\n\nThen the visit.");
  assert.equal(safetyFirst("Who's on tomorrow?", "Ann."), "Ann.");
  for (const t of ["he has chest pains", "she can\u2019t breathe", "he is choking"]) assert.ok(looksLikeEmergency(t), t);
});

test("Twilio signatures cover the address and every field", () => {
  const params = { From: "+447700900123", Body: "YES 4821" };
  const sig = twilioSignature("token", "https://x.test/hook", params);
  assert.ok(
    validTwilioSignature(
      "token",
      sig,
      ["https://other.test", "https://x.test/hook"],
      params,
    ),
  );
  assert.ok(
    !validTwilioSignature("wrong", sig, ["https://x.test/hook"], params),
  );
  assert.ok(
    !validTwilioSignature("token", sig, ["https://x.test/hook"], {
      ...params,
      Body: "NO 4821",
    }),
  );
  assert.ok(
    !validTwilioSignature("token", null, ["https://x.test/hook"], params),
  );
});

test(
  "a shift is filled by text: offered in a wave, first YES booked, the rest told",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = `pb${Date.now().toString(36)}`;
    const year = new Date(Date.now() + 400 * 86_400_000);
    // Our own carers and Package, far from the demo rota, so nothing else interferes.
    const pkg = await prisma.package.create({
      data: { agencyId, kind: "CARE_RECEIVER", name: `Test ${tag}` },
    });
    const mk = (n: number, phone: string | null) =>
      prisma.carer.create({
        data: {
          agencyId,
          firstName: `T${n}`,
          lastName: tag,
          phone,
          status: "ACTIVE",
          checks: {
            create: [
              { kind: "DBS", name: "Enhanced DBS", expiresAt: year },
              { kind: "RIGHT_TO_WORK", name: "Right to work", expiresAt: null },
            ],
          },
        },
      });
    const [a, b, noPhone] = [
      await mk(1, "07700 900901"),
      await mk(2, "07700 900902"),
      await mk(3, null),
    ];
    await prisma.teamMember.createMany({
      data: [a, b, noPhone].map((c) => ({ packageId: pkg.id, carerId: c.id })),
    });
    const start = new Date(Date.now() + 3 * 86_400_000);
    start.setHours(4, 0, 0, 0);
    const shift = await prisma.shift.create({
      data: {
        agencyId,
        packageId: pkg.id,
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        status: "OPEN",
      },
    });
    const bot = await prisma.pushbot.upsert({
      where: { agencyId },
      create: { agencyId },
      update: {},
    });

    try {
      // Midday, so the texts can go whatever time the tests run.
      const noon = londonTime(londonDay(new Date()), "12:00")!;
      const started = await startCampaign(agencyId, shift.id, admin, noon);
      assert.equal(started.ok, true);
      const offers = await prisma.shiftOffer.findMany({
        where: { shiftId: shift.id },
      });
      const mine = offers.filter((o) => [a.id, b.id].includes(o.carerId));
      assert.equal(
        mine.length,
        2,
        "both of ours with a mobile were offered it",
      );
      assert.ok(
        !offers.some((o) => o.carerId === noPhone.id),
        "no mobile, no text",
      );
      const sent = await prisma.smsMessage.findMany({
        where: { offerId: { in: mine.map((o) => o.id) } },
      });
      assert.ok(
        sent.every(
          (t) => t.status === "NOT_SENT" && /Reply YES \d{4}/.test(t.body),
        ),
      );
      assert.deepEqual(await startCampaign(agencyId, shift.id, admin, noon), {
        ok: false,
        error: "Already filling this shift by text.",
      });

      // B says no with the code; A says yes with theirs.
      const offerA = mine.find((o) => o.carerId === a.id)!;
      const offerB = mine.find((o) => o.carerId === b.id)!;
      assert.match(
        (await handleInbound(bot.id, "+447700900901", "YES", null))!,
        /4-digit code/,
        "a bare YES books nothing",
      );
      assert.match(
        (await handleInbound(
          bot.id,
          "+447700900902",
          `No ${offerB.code}`,
          null,
        ))!,
        /won't book you/,
      );
      assert.match(
        (await handleInbound(
          bot.id,
          "07700 900901",
          `yes ${offerA.code}`,
          null,
        ))!,
        /You're booked/,
      );
      const booked = await prisma.shift.findUniqueOrThrow({
        where: { id: shift.id },
      });
      assert.equal(booked.carerId, a.id);
      assert.equal(booked.status, "BOOKED");
      const campaign = await prisma.pushbotCampaign.findFirstOrThrow({
        where: { shiftId: shift.id },
      });
      assert.equal(campaign.outcome, "filled");
      // Anyone still holding it was told it's gone.
      const others = await prisma.shiftOffer.findMany({
        where: { shiftId: shift.id, carerId: { notIn: [a.id, b.id] } },
      });
      assert.ok(others.every((o) => o.status === "GONE"));
      // A late YES is turned away politely.
      assert.match(
        (await handleInbound(
          bot.id,
          "+447700900902",
          `YES ${offerB.code}`,
          null,
        ))!,
        /already been filled/,
      );
      assert.equal(
        await prisma.signal.count({
          where: { carerId: b.id, kind: "OFFER_DECLINED" },
        }),
        1,
      );

      // STOP and START; and an emergency always gets 999.
      assert.match(
        (await handleInbound(bot.id, "+447700900902", "STOP", null))!,
        /won't get any more texts/,
      );
      assert.ok(
        (await prisma.carer.findUniqueOrThrow({ where: { id: b.id } }))
          .smsOptOutAt,
      );
      assert.match(
        (await handleInbound(bot.id, "+447700900902", "start", null))!,
        /back on/,
      );
      assert.equal(
        await handleInbound(
          bot.id,
          "+447700900902",
          "Mrs is on the floor, she fell",
          null,
        ),
        EMERGENCY_REPLY,
      );
      assert.equal(
        await handleInbound(bot.id, "+447700999999", "hello", null),
        null,
        "strangers get no reply",
      );

      await tickCampaigns();
    } finally {
      // Every text about this shift's offers (demo carers may have been offered it too), and our test numbers' texts.
      const offerIds = (
        await prisma.shiftOffer.findMany({
          where: { shiftId: shift.id },
          select: { id: true },
        })
      ).map((o) => o.id);
      await prisma.smsMessage.deleteMany({
        where: {
          agencyId,
          OR: [
            { offerId: { in: offerIds } },
            {
              phone: {
                in: ["+447700900901", "+447700900902", "+447700999999"],
              },
            },
          ],
        },
      });
      await prisma.inboxItem.deleteMany({
        where: { agencyId, body: { contains: tag } },
      });
      await prisma.signal.deleteMany({
        where: { carerId: { in: [a.id, b.id, noPhone.id] } },
      });
      await prisma.shift.delete({ where: { id: shift.id } });
      await prisma.package.delete({ where: { id: pkg.id } });
      await prisma.carer.deleteMany({
        where: { id: { in: [a.id, b.id, noPhone.id] } },
      });
    }
  },
);
