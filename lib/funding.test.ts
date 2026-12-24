// Payers and contracts (D75).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  allocate,
  chargedMinutes,
  fundingFor,
  generateContractInvoices,
  periodFor,
  poundsToPence,
  priceVisit,
  saveContract,
  savePayer,
  saveRateCard,
  tierFor,
} from "./funding";
import { generateInvoices, invoiceCsv } from "./invoices";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

const at = (iso: string) => new Date(iso);
const visit = (start: string, mins: number, breakMins = 0) => ({
  startAt: at(start),
  endAt: new Date(at(start).getTime() + mins * 60_000),
  breakMins,
});
const HOLIDAYS = new Set(["2026-12-25"]);

test("weekday, weekend and bank-holiday rates, with minimum, rounding and a visit fee", () => {
  assert.equal(tierFor(at("2026-12-23T09:00:00Z"), HOLIDAYS), "Weekday");
  assert.equal(tierFor(at("2026-12-26T09:00:00Z"), HOLIDAYS), "Weekend");
  assert.equal(tierFor(at("2026-12-25T09:00:00Z"), HOLIDAYS), "Bank holiday");
  // 23:30 UTC on 24 Dec in winter is still the 24th in London.
  assert.equal(tierFor(at("2026-12-24T23:30:00Z"), HOLIDAYS), "Weekday");

  const card = {
    weekdayPence: 2400,
    weekendPence: 2700,
    bankHolidayPence: null,
    minMinutes: 30,
    roundTo: 15,
    visitFeePence: 150,
  };
  assert.equal(
    chargedMinutes(card, visit("2026-12-23T09:00:00Z", 20)),
    30,
    "short visits bill the minimum",
  );
  assert.equal(
    chargedMinutes(card, visit("2026-12-23T09:00:00Z", 50, 5)),
    45,
    "less break, rounded up to 15",
  );
  const xmas = priceVisit(card, visit("2026-12-25T09:00:00Z", 60), HOLIDAYS);
  assert.deepEqual(
    [xmas.tier, xmas.ratePence, xmas.amountPence],
    ["Bank holiday", 2700, 2700 + 150],
    "no bank-holiday rate falls back to weekend",
  );
});

test("billing periods: weeks start on Monday, four-weekly from that Monday, months by the calendar", () => {
  const w = periodFor("WEEKLY", "2026-12-24")!;
  assert.equal(w.start.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(w.end.toISOString(), "2026-12-28T00:00:00.000Z");
  const f = periodFor("FOUR_WEEKLY", "2026-12-24")!;
  assert.equal(f.end.toISOString(), "2027-01-18T00:00:00.000Z");
  const m = periodFor("MONTHLY", "2026-07-15")!;
  assert.equal(
    m.start.toISOString(),
    "2026-06-30T23:00:00.000Z",
    "midnight in BST",
  );
  assert.equal(periodFor("WEEKLY", "2026-02-30"), null);
});

test("each week, visits fill contracts in order up to their hours; a top-up takes the rest", () => {
  const council = {
    id: "council",
    priority: 1,
    weeklyMinutes: 120,
    startsOn: at("2026-01-01"),
    endsOn: null,
  };
  const family = {
    id: "family",
    priority: 2,
    weeklyMinutes: null,
    startsOn: at("2026-01-01"),
    endsOn: null,
  };
  const visits = [0, 1, 2].map((d) => ({
    id: `v${d}`,
    startAt: at(`2026-12-2${1 + d}T09:00:00Z`),
    minutes: 60,
  }));
  assert.deepEqual(
    [...allocate(visits, [family, council]).values()],
    ["council", "council", "family"],
  );
  assert.deepEqual(
    [...allocate(visits, [council]).values()],
    ["council", "council", null],
    "beyond the hours with no other payer: unfunded",
  );
  // A new week starts afresh; an ended contract stops paying.
  const next = { id: "n", startAt: at("2026-12-28T09:00:00Z"), minutes: 60 };
  assert.equal(allocate([...visits, next], [council]).get("n"), "council");
  assert.equal(
    allocate([next], [{ ...council, endsOn: at("2026-12-27") }]).get("n"),
    null,
  );
  // A visit already invoiced stays with its contract.
  assert.equal(
    allocate([{ ...visits[0]!, contractId: "family" }], [council, family]).get(
      "v0",
    ),
    "family",
  );
});

test("money as typed", () => {
  assert.equal(poundsToPence("£23.50"), 2350);
  assert.equal(poundsToPence(""), null);
  assert.ok(Number.isNaN(poundsToPence("23.505")));
});

test(
  "contracts draft one invoice per payer, split by commissioned hours, priced on each rate card",
  { skip },
  async () => {
    const agency = await prisma.agency.create({
      data: { name: `Funding test ${Date.now()}` },
    });
    const actor = await prisma.user.create({
      data: {
        agencyId: agency.id,
        email: `funding-${Date.now()}@test.invalid`,
        name: "Funding test",
        role: "ADMIN",
      },
    });
    try {
      const pkg = await prisma.package.create({
        data: {
          agencyId: agency.id,
          kind: "CARE_RECEIVER",
          name: "Mrs T.",
          fundingBody: "Old way",
          hourlyRate: 20,
        },
      });
      assert.equal(
        (
          await savePayer(actor, {
            name: "T",
            kind: "COUNCIL",
            sendBy: "EMAIL",
          })
        ).ok,
        false,
        "email invoices need an email",
      );
      const council = await savePayer(actor, {
        name: "Test Council",
        kind: "COUNCIL",
        email: "inv@council.example",
        reference: "SUP-1",
      });
      const niece = await savePayer(actor, {
        name: "Test Niece",
        kind: "FAMILY",
        email: "niece@example.com",
      });
      const cRate = await saveRateCard(actor, {
        name: "Council",
        weekdayPence: 2400,
        weekendPence: 3000,
        minMinutes: 30,
        roundTo: 15,
      });
      const pRate = await saveRateCard(actor, {
        name: "Private",
        weekdayPence: 3000,
        visitFeePence: 200,
      });
      assert.ok(council.ok && niece.ok && cRate.ok && pRate.ok);
      const startsOn = at("2026-11-01T00:00:00Z");
      assert.ok(
        (
          await saveContract(actor, {
            payerId: council.id,
            packageId: pkg.id,
            rateCardId: cRate.id,
            service: "Personal care",
            reference: "PO-9",
            cycle: "WEEKLY",
            weeklyHours: 2,
            startsOn,
          })
        ).ok,
      );
      assert.ok(
        (
          await saveContract(actor, {
            payerId: niece.id,
            packageId: pkg.id,
            rateCardId: pRate.id,
            service: "Top-up",
            cycle: "WEEKLY",
            weeklyHours: null,
            priority: 2,
            startsOn,
          })
        ).ok,
      );

      // Mon, Tue, Wed and Sat of one week, an hour each (Saturday is the weekend).
      for (const d of ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-21"])
        await prisma.shift.create({
          data: {
            agencyId: agency.id,
            packageId: pkg.id,
            status: "COMPLETED",
            startAt: at(`${d}T10:00:00Z`),
            endAt: at(`${d}T11:00:00Z`),
          },
        });

      const period = periodFor("WEEKLY", "2026-11-18")!;
      const run = await generateContractInvoices(
        agency.id,
        "WEEKLY",
        period.start,
        period.end,
        actor.id,
      );
      assert.deepEqual(run.unfunded, []);
      const invs = await prisma.invoice.findMany({
        where: { agencyId: agency.id },
        include: { lines: { orderBy: { startAt: "asc" } }, package: true },
        orderBy: { billTo: "asc" },
      });
      assert.deepEqual(
        invs.map((i) => [i.billTo, i.lines.length, i.totalPence]),
        [
          ["Test Council", 2, 4800],
          ["Test Niece", 2, 3200 + 3200],
        ],
      );
      assert.equal(invs[0]!.reference, "SUP-1 · PO-9");
      assert.match(invoiceCsv(invs[0]!), /^invoice,bill_to,reference,package,/);

      // Nothing twice; and the old one-rate run leaves contract-funded Packages alone.
      assert.equal(
        (
          await generateContractInvoices(
            agency.id,
            "WEEKLY",
            period.start,
            period.end,
            actor.id,
          )
        ).created.length,
        0,
      );
      assert.equal(
        (await generateInvoices(agency.id, period.start, period.end, actor.id))
          .created.length,
        0,
      );

      // This week's view: hours commissioned against booked.
      const f = await fundingFor(agency.id, pkg.id, at("2026-11-19T12:00:00Z"));
      assert.deepEqual(
        f.lines.map((l) => [l.payer, l.commissionedMinutes, l.plannedMinutes]),
        [
          ["Test Council", 120, 120],
          ["Test Niece", null, 120],
        ],
      );
    } finally {
      await prisma.invoice.deleteMany({ where: { agencyId: agency.id } });
      await prisma.contract.deleteMany({ where: { agencyId: agency.id } });
      await prisma.agency.delete({ where: { id: agency.id } });
    }
  },
);
