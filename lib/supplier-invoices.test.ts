import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { ukMonth } from "./invoices";
import { checkInvoice, confirmedVisits } from "./supplier-invoices";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("an agency's invoice is checked against confirmed hours and the agreed rate", () => {
  // 10 confirmed hours at £28.50 = £285.00
  assert.equal(
    checkInvoice({ minutes: 600, amountPence: 28500 }, 600, 2850).matches,
    true,
  );
  assert.equal(
    checkInvoice({ minutes: 600, amountPence: 28540 }, 600, 2850).matches,
    true,
    "within 50p of rounding",
  );
  const moreHours = checkInvoice(
    { minutes: 660, amountPence: 31350 },
    600,
    2850,
  );
  assert.equal(moreHours.matches, false);
  assert.equal(moreHours.minutesDiff, 60);
  assert.equal(moreHours.penceDiff, 2850);
  const dearer = checkInvoice({ minutes: 600, amountPence: 30000 }, 600, 2850);
  assert.equal(dearer.matches, false, "right hours, wrong money");
  assert.equal(dearer.penceDiff, 1500);
  const noRate = checkInvoice({ minutes: 600, amountPence: 99999 }, 600, null);
  assert.equal(noRate.expectedPence, null);
  assert.equal(
    noRate.matches,
    true,
    "without a rate only the hours can be checked",
  );
});

test(
  "only that agency's confirmed visits in that month count",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    const pkg = await prisma.package.create({
      data: { agencyId, kind: "CARE_RECEIVER", name: `SI ${tag}` },
    });
    const [mine, other] = await Promise.all([
      prisma.supplyAgency.create({
        data: { agencyId, name: `Mine ${tag}`, ratePence: 2850 },
      }),
      prisma.supplyAgency.create({ data: { agencyId, name: `Other ${tag}` } }),
    ]);
    const at = (m: number, d: number) => new Date(Date.UTC(2024, m, d, 9));
    const shifts = await Promise.all(
      [at(4, 3), at(4, 20), at(5, 1)].map((s) =>
        prisma.shift.create({
          data: {
            agencyId,
            packageId: pkg.id,
            startAt: s,
            endAt: new Date(s.getTime() + 3_600_000),
            status: "COMPLETED",
          },
        }),
      ),
    );
    const reqs = await Promise.all([
      prisma.supplyRequest.create({
        data: {
          agencyId,
          shiftId: shifts[0]!.id,
          supplyAgencyId: mine.id,
          status: "DONE",
          minutesWorked: 60,
        },
      }),
      prisma.supplyRequest.create({
        data: {
          agencyId,
          shiftId: shifts[1]!.id,
          supplyAgencyId: other.id,
          status: "DONE",
          minutesWorked: 60,
        },
      }),
      prisma.supplyRequest.create({
        data: {
          agencyId,
          shiftId: shifts[2]!.id,
          supplyAgencyId: mine.id,
          status: "DONE",
          minutesWorked: 60,
        },
      }),
    ]);
    try {
      const may = ukMonth("2024-05")!;
      const visits = await confirmedVisits(
        agencyId,
        mine.id,
        may.start,
        may.end,
      );
      assert.deepEqual(
        visits.map((v) => v.id),
        [reqs[0]!.id],
        "not the other agency's, not June's",
      );
    } finally {
      await prisma.supplyRequest.deleteMany({
        where: { id: { in: reqs.map((r) => r.id) } },
      });
      await prisma.shift.deleteMany({
        where: { id: { in: shifts.map((s) => s.id) } },
      });
      await prisma.supplyAgency.deleteMany({
        where: { id: { in: [mine.id, other.id] } },
      });
      await prisma.package.delete({ where: { id: pkg.id } });
    }
  },
);
