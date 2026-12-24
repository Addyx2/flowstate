import assert from "node:assert/strict";
import { test } from "node:test";

import { period, presets } from "../app/(app)/office/payroll/period";
import { ukDate } from "./invoices";
import {
  actualMinutes,
  carersCsv,
  dayKind,
  summarise,
  type PayVisit,
} from "./payroll";

const at = (iso: string) => new Date(iso);
const visit = (over: Partial<PayVisit>): PayVisit => ({
  shiftId: Math.random().toString(36),
  carerId: "c1",
  startAt: at("2026-11-02T08:00:00Z"),
  endAt: at("2026-11-02T09:00:00Z"),
  breakMins: 0,
  checkInAt: null,
  checkOutAt: null,
  packageName: "Mrs A.",
  ...over,
});

test("planned hours less breaks; actual hours only with check-in and check-out", () => {
  assert.equal(
    actualMinutes({
      checkInAt: at("2026-11-02T08:05:00Z"),
      checkOutAt: at("2026-11-02T09:10:00Z"),
      breakMins: 0,
    }),
    65,
  );
  assert.equal(
    actualMinutes({
      checkInAt: at("2026-11-02T08:05:00Z"),
      checkOutAt: null,
      breakMins: 0,
    }),
    null,
  );
  assert.equal(
    actualMinutes({
      checkInAt: at("2026-11-02T08:00:00Z"),
      checkOutAt: at("2026-11-02T20:00:00Z"),
      breakMins: 30,
    }),
    690,
  );
});

test("days are weekday, weekend or bank holiday by the UK day the visit starts", () => {
  const bh = new Set(["2026-12-25"]);
  assert.equal(dayKind(at("2026-11-30T09:00:00Z"), bh), "weekday"); // Monday
  assert.equal(dayKind(at("2026-11-29T09:00:00Z"), bh), "weekend"); // Sunday
  assert.equal(dayKind(at("2026-12-25T09:00:00Z"), bh), "bankHoliday");
  assert.equal(
    dayKind(at("2026-08-29T23:30:00Z"), new Set()),
    "weekend",
    "00:30 BST on Sunday 30 Aug, not Saturday in UTC terms",
  );
});

test("each carer's hours are added up, and the CSV carries them", () => {
  const names = new Map([
    ["c1", "Sarah Mensah"],
    ["c2", "Mark Ellis"],
  ]);
  const rows = summarise(
    [
      visit({
        checkInAt: at("2026-11-02T08:00:00Z"),
        checkOutAt: at("2026-11-02T09:00:00Z"),
      }),
      visit({
        startAt: at("2026-11-01T08:00:00Z"),
        endAt: at("2026-11-01T08:30:00Z"),
      }), // Sunday, no check-out
      visit({
        carerId: "c2",
        startAt: at("2026-12-25T10:00:00Z"),
        endAt: at("2026-12-25T11:00:00Z"),
      }),
    ],
    names,
    new Set(["2026-12-25"]),
  );
  assert.deepEqual(
    rows.map((r) => r.name),
    ["Mark Ellis", "Sarah Mensah"],
  );
  const sarah = rows[1]!;
  assert.equal(sarah.visits, 2);
  assert.equal(sarah.plannedMinutes, 90);
  assert.deepEqual([sarah.actualMinutes, sarah.actualVisits], [60, 1]);
  assert.deepEqual(sarah.byDay, { weekday: 60, weekend: 30, bankHoliday: 0 });
  assert.equal(rows[0]!.byDay.bankHoliday, 60);
  const csv = carersCsv(
    rows,
    at("2026-11-01T00:00:00Z"),
    at("2026-12-26T00:00:00Z"),
  ).split("\r\n");
  assert.equal(
    csv[2],
    "01/11/2026,25/12/2026,Sarah Mensah,2,1.50,1.00,1,1.00,0.50,0.00",
  );
});

test("pay periods: real UK days, inclusive end, last week by default", () => {
  assert.equal(ukDate("2026-02-30"), null);
  assert.equal(ukDate("2026-07-01")!.toISOString(), "2026-06-30T23:00:00.000Z");
  const now = at("2026-12-02T10:00:00Z"); // Wednesday
  assert.deepEqual(presets(now)[0], {
    label: "Last week",
    from: "2026-11-23",
    to: "2026-11-29",
  });
  assert.deepEqual(presets(now)[1], {
    label: "Last month",
    from: "2026-11-01",
    to: "2026-11-30",
  });
  const p = period({}, now);
  assert.equal(p.fromText, "2026-11-23");
  assert.equal(
    p.to.toISOString(),
    "2026-11-30T00:00:00.000Z",
    "Sunday is included",
  );
  assert.equal(
    period({ from: "2026-01-01", to: "2026-12-31" }, now).valid,
    false,
    "at most three months",
  );
});
