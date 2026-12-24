import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  amountPence,
  billableMinutes,
  generateInvoices,
  invoiceCsv,
  money,
  toPence,
  ukMonth,
} from "./invoices";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("visits bill planned minutes less breaks, to the penny", () => {
  const start = new Date("2026-11-02T08:00:00Z");
  assert.equal(
    billableMinutes({
      startAt: start,
      endAt: new Date(start.getTime() + 45 * 60_000),
      breakMins: 0,
    }),
    45,
  );
  assert.equal(
    billableMinutes({
      startAt: start,
      endAt: new Date(start.getTime() + 12 * 3_600_000),
      breakMins: 30,
    }),
    690,
  );
  assert.equal(amountPence(45, 2450), 1838); // 0.75h × £24.50 = £18.375 → £18.38
  assert.equal(amountPence(30, 2475), 1238);
  assert.equal(toPence("24.50"), 2450);
  assert.equal(toPence(null), null);
  assert.equal(toPence("0"), null);
  assert.equal(money(123456), "£1,234.56");
});

test("a month is a UK month, in winter and in summer", () => {
  assert.equal(
    ukMonth("2026-12")!.start.toISOString(),
    "2026-12-01T00:00:00.000Z",
  ); // GMT
  assert.equal(
    ukMonth("2026-07")!.start.toISOString(),
    "2026-06-30T23:00:00.000Z",
  ); // BST
  assert.equal(
    ukMonth("2026-12")!.end.toISOString(),
    "2027-01-01T00:00:00.000Z",
  );
  assert.equal(ukMonth("2026-13"), null);
  assert.equal(ukMonth("nov"), null);
});

test(
  "invoices bill each completed visit once; voiding frees them",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    // A month long ago, so nothing else is billed in it.
    const month = ukMonth("2024-03")!;
    const rated = await prisma.package.create({
      data: {
        agencyId,
        kind: "CARE_RECEIVER",
        name: `Inv ${tag}`,
        fundingBody: "Test City Council",
        hourlyRate: "24.50",
      },
    });
    const unrated = await prisma.package.create({
      data: { agencyId, kind: "CARE_RECEIVER", name: `NoRate ${tag}` },
    });
    const at = (d: number, h: number) => new Date(Date.UTC(2024, 2, d, h));
    const shifts = await Promise.all([
      prisma.shift.create({
        data: {
          agencyId,
          packageId: rated.id,
          startAt: at(4, 8),
          endAt: at(4, 9),
          status: "COMPLETED",
        },
      }),
      prisma.shift.create({
        data: {
          agencyId,
          packageId: rated.id,
          startAt: at(5, 8),
          endAt: new Date(at(5, 8).getTime() + 30 * 60_000),
          status: "COMPLETED",
        },
      }),
      prisma.shift.create({
        data: {
          agencyId,
          packageId: rated.id,
          startAt: at(6, 8),
          endAt: at(6, 9),
          status: "CANCELLED",
        },
      }),
      prisma.shift.create({
        data: {
          agencyId,
          packageId: unrated.id,
          startAt: at(4, 10),
          endAt: at(4, 11),
          status: "COMPLETED",
        },
      }),
    ]);
    const made: string[] = [];
    try {
      const first = await generateInvoices(
        agencyId,
        month.start,
        month.end,
        admin.id,
      );
      const mine = first.created.filter((c) => c.packageName === rated.name);
      assert.equal(mine.length, 1);
      made.push(mine[0]!.id);
      assert.match(mine[0]!.number, /^INV-202403-\d{4}$/);
      assert.equal(
        mine[0]!.totalPence,
        2450 + 1225,
        "1h + 30m at £24.50; the cancelled visit isn't billed",
      );
      assert.ok(first.noRate.includes(unrated.name));
      const inv = await prisma.invoice.findUniqueOrThrow({
        where: { id: mine[0]!.id },
        include: { package: true, lines: true },
      });
      assert.equal(inv.billTo, "Test City Council");
      assert.equal(inv.status, "DRAFT");
      assert.equal(inv.minutes, 90);
      assert.match(
        invoiceCsv(inv),
        /^invoice,bill_to,reference,package,date,start,end,hours,rate,tier,visit_fee,amount\r\n[\s\S]*1\.00,24\.50,,0\.00,24\.50\r\n/,
      );

      // Running it again bills nothing twice.
      const again = await generateInvoices(
        agencyId,
        month.start,
        month.end,
        admin.id,
      );
      assert.ok(!again.created.some((c) => c.packageName === rated.name));

      // Voiding frees the visits for a new invoice, with the next number.
      await prisma.invoice.update({
        where: { id: inv.id },
        data: { status: "VOID" },
      });
      const redo = await generateInvoices(
        agencyId,
        month.start,
        month.end,
        admin.id,
      );
      const re = redo.created.find((c) => c.packageName === rated.name)!;
      made.push(re.id);
      assert.equal(re.totalPence, 3675);
      assert.notEqual(re.number, inv.number);
    } finally {
      await prisma.invoice.deleteMany({ where: { id: { in: made } } });
      await prisma.shift.deleteMany({
        where: { id: { in: shifts.map((s) => s.id) } },
      });
      await prisma.package.deleteMany({
        where: { id: { in: [rated.id, unrated.id] } },
      });
    }
  },
);
