// The supply flow on the demo database (DATABASE_URL). No email is sent without RESEND_API_KEY.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { bookShift } from "./shifts";
import {
  bookOffer,
  cancelBooking,
  confirmHours,
  linkDays,
  recordAnswer,
  recordNoShow,
  sendRequests,
} from "./supply";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("a request link closes when the shift starts, and lasts at most three days", () => {
  const now = new Date("2026-12-01T09:00:00Z");
  assert.equal(linkDays(new Date("2026-12-10T09:00:00Z"), now), 3);
  assert.equal(linkDays(new Date("2026-12-02T09:00:00Z"), now), 1);
  assert.ok(linkDays(new Date("2026-12-01T09:30:00Z"), now) < 0.1);
});

test(
  "agencies are asked, one worker is booked, the rest are closed; hours make the visit done",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    const pkg = await prisma.package.create({
      data: {
        agencyId,
        kind: "CARE_RECEIVER",
        name: `Sup ${tag}`,
        postcode: "S10 3JJ",
      },
    });
    const [a, b, c] = await Promise.all(
      ["Alpha", "Beta", "Gamma"].map((n, i) =>
        prisma.supplyAgency.create({
          data: { agencyId, name: `${n} ${tag}`, rank: i + 1 },
        }),
      ),
    );
    const start = new Date(Date.now() + 5 * 86_400_000);
    start.setHours(3, 0, 0, 0);
    const shift = await prisma.shift.create({
      data: {
        agencyId,
        packageId: pkg.id,
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        status: "OPEN",
      },
    });
    const past = await prisma.shift.create({
      data: {
        agencyId,
        packageId: pkg.id,
        startAt: new Date(Date.now() - 3 * 3_600_000),
        endAt: new Date(Date.now() - 2 * 3_600_000),
        status: "SUPPLIED",
      },
    });
    const past2 = await prisma.shift.create({
      data: {
        agencyId,
        packageId: pkg.id,
        startAt: new Date(Date.now() - 5 * 3_600_000),
        endAt: new Date(Date.now() - 4 * 3_600_000),
        status: "SUPPLIED",
      },
    });
    const carer = await prisma.carer.findFirstOrThrow({
      where: { agencyId, status: "ACTIVE" },
    });
    try {
      const sent = await sendRequests(
        agencyId,
        shift.id,
        [a.id, b.id, c.id],
        admin,
      );
      assert.ok(
        sent.ok &&
          sent.sent.length === 3 &&
          sent.sent.every((s) => /\/l\/[\w-]{20,}$/.test(s.url) && !s.emailed),
      );
      const again = await sendRequests(agencyId, shift.id, [a.id], admin);
      assert.ok(
        again.ok && again.sent.length === 0 && again.alreadyAsked.length === 1,
        "nobody is asked twice",
      );

      const reqs = await prisma.supplyRequest.findMany({
        where: { shiftId: shift.id },
      });
      const reqA = reqs.find((r) => r.supplyAgencyId === a.id)!;
      const reqB = reqs.find((r) => r.supplyAgencyId === b.id)!;
      const reqC = reqs.find((r) => r.supplyAgencyId === c.id)!;
      await recordAnswer(reqA.linkId!, {
        cover: true,
        worker: "Pat Agency",
        contact: "07700 900555",
      });
      await recordAnswer(reqB.linkId!, { cover: false });
      assert.equal(
        (
          await prisma.supplyRequest.findUniqueOrThrow({
            where: { id: reqA.id },
          })
        ).status,
        "OFFERED",
      );
      assert.equal(
        (
          await prisma.supplyRequest.findUniqueOrThrow({
            where: { id: reqB.id },
          })
        ).status,
        "DECLINED",
      );

      assert.deepEqual(await bookOffer(agencyId, reqA.id, false, admin), {
        ok: false,
        error:
          "Confirm the agency has checked this worker's DBS and right to work.",
      });
      const booked = await bookOffer(agencyId, reqA.id, true, admin);
      assert.equal(booked.ok, true);
      assert.equal(
        (await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } }))
          .status,
        "SUPPLIED",
      );
      const closed = await prisma.supplyRequest.findUniqueOrThrow({
        where: { id: reqC.id },
      });
      assert.equal(
        closed.status,
        "CANCELLED",
        "the agency still asked is told it's covered",
      );
      assert.ok(
        (await prisma.link.findUniqueOrThrow({ where: { id: reqC.linkId! } }))
          .revokedAt,
        "and its link no longer works",
      );

      const own = await bookShift(agencyId, shift.id, carer.id);
      assert.equal(
        own.ok,
        false,
        "our own carer can't be booked over an agency worker",
      );

      assert.equal((await cancelBooking(agencyId, reqA.id, admin)).ok, true);
      assert.equal(
        (await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } }))
          .status,
        "OPEN",
      );

      // After a visit: hours confirmed make it done; nobody coming opens it again.
      const done = await prisma.supplyRequest.create({
        data: {
          agencyId,
          shiftId: past.id,
          supplyAgencyId: a.id,
          status: "BOOKED",
          workerName: "Pat",
          checksConfirmed: true,
        },
      });
      assert.equal((await confirmHours(agencyId, done.id, 60, admin)).ok, true);
      assert.equal(
        (await prisma.shift.findUniqueOrThrow({ where: { id: past.id } }))
          .status,
        "COMPLETED",
      );
      assert.equal(
        (
          await prisma.supplyRequest.findUniqueOrThrow({
            where: { id: done.id },
          })
        ).minutesWorked,
        60,
      );
      const gone = await prisma.supplyRequest.create({
        data: {
          agencyId,
          shiftId: past2.id,
          supplyAgencyId: b.id,
          status: "BOOKED",
          workerName: "Sam",
          checksConfirmed: true,
        },
      });
      assert.equal((await recordNoShow(agencyId, gone.id, admin)).ok, true);
      assert.equal(
        (await prisma.shift.findUniqueOrThrow({ where: { id: past2.id } }))
          .status,
        "OPEN",
      );
    } finally {
      const linkIds = (
        await prisma.supplyRequest.findMany({
          where: { shiftId: { in: [shift.id, past.id, past2.id] } },
          select: { linkId: true },
        })
      )
        .map((r) => r.linkId)
        .filter((x): x is string => !!x);
      await prisma.supplyRequest.deleteMany({
        where: { shiftId: { in: [shift.id, past.id, past2.id] } },
      });
      await prisma.link.deleteMany({ where: { id: { in: linkIds } } });
      await prisma.shift.deleteMany({
        where: { id: { in: [shift.id, past.id, past2.id] } },
      });
      await prisma.supplyAgency.deleteMany({
        where: { id: { in: [a.id, b.id, c.id] } },
      });
      await prisma.package.delete({ where: { id: pkg.id } });
    }
  },
);
