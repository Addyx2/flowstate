import assert from "node:assert/strict";
import { test } from "node:test";

import { attainability, firstWeek, hasGap, type CarerFacts } from "./bids";

const t = (iso: string) => new Date(iso);

test("a gap is free time inside the window, around what's booked", () => {
  const from = t("2026-12-07T07:00:00Z");
  const to = t("2026-12-07T10:00:00Z");
  assert.equal(hasGap([], from, to, 30), true);
  const busy = [
    { startAt: t("2026-12-07T07:00:00Z"), endAt: t("2026-12-07T09:45:00Z") },
  ];
  assert.equal(hasGap(busy, from, to, 30), false, "only 15 minutes left");
  assert.equal(hasGap(busy, from, to, 15), true);
  const two = [
    { startAt: t("2026-12-07T07:00:00Z"), endAt: t("2026-12-07T08:00:00Z") },
    { startAt: t("2026-12-07T08:45:00Z"), endAt: t("2026-12-07T10:00:00Z") },
  ];
  assert.equal(hasGap(two, from, to, 45), true, "the 45 minutes between them");
  assert.equal(hasGap(two, from, to, 50), false);
});

test("the first week is seven UK days, across the clock change", () => {
  const days = firstWeek(t("2026-10-22T12:00:00Z"));
  assert.equal(days.length, 7);
  assert.equal(days[0]!.toISOString(), "2026-10-21T23:00:00.000Z"); // 22 Oct, BST
  assert.equal(days[6]!.toISOString(), "2026-10-28T00:00:00.000Z"); // 28 Oct, GMT
});

test("each slot names who can cover it, and why the rest can't", () => {
  const days = firstWeek(t("2026-12-07T12:00:00Z"));
  const home = { lat: 53.38, lng: -1.5 };
  const carer = (over: Partial<CarerFacts>): CarerFacts => ({
    id: Math.random().toString(36),
    name: "X",
    lat: 53.381,
    lng: -1.501,
    maxWeeklyHours: 48,
    blockers: [],
    busy: [],
    weekMinutes: 0,
    ...over,
  });
  // Ann is booked every lunchtime; Bob only on two days.
  const lunch = (d: Date) => ({
    startAt: new Date(d.getTime() + 12 * 3_600_000),
    endAt: new Date(d.getTime() + 14 * 3_600_000),
  });
  const carers = [
    carer({ name: "Ann", busy: days.map(lunch) }),
    carer({ name: "Bob", busy: days.slice(0, 2).map(lunch) }),
    carer({ name: "Cat" }),
    carer({
      name: "Dan",
      blockers: ["Enhanced DBS expired by the start date"],
    }),
    carer({ name: "Eve", lat: 53.6, lng: -1.5 }), // ~15 miles
    carer({ name: "Fay", weekMinutes: 47.5 * 60 }),
    carer({ name: "Gus", lat: null, lng: null }),
  ];
  const r = attainability(
    {
      ...home,
      slots: ["MORNING", "LUNCH"],
      minutesPerVisit: 30,
      carersPerVisit: 1,
      days,
    },
    carers,
  );
  const [morning, lunchSlot] = r.slots;
  assert.deepEqual(morning!.everyDay.map((c) => c.name).sort(), [
    "Ann",
    "Bob",
    "Cat",
  ]);
  assert.equal(morning!.verdict, "covered");
  assert.deepEqual(
    lunchSlot!.everyDay.map((c) => c.name),
    ["Cat"],
  );
  assert.deepEqual(
    lunchSlot!.someDays.map((c) => [c.name, c.freeDays]),
    [["Bob", 5]],
  );
  const why = Object.fromEntries(
    lunchSlot!.excluded.map((e) => [e.name, e.reason]),
  );
  assert.match(why.Ann!, /already booked every lunch/);
  assert.match(why.Dan!, /DBS expired/);
  assert.match(why.Eve!, /miles away/);
  assert.match(why.Fay!, /over 48 hours/);
  assert.match(why.Gus!, /location isn't known/);
  assert.equal(r.verdict, "attainable");

  const double = attainability(
    { ...home, slots: ["LUNCH"], minutesPerVisit: 30, carersPerVisit: 2, days },
    carers,
  );
  assert.equal(
    double.slots[0]!.verdict,
    "partly",
    "a double-up needs two free every day",
  );
  assert.equal(double.verdict, "partly");

  const nowhere = attainability(
    {
      lat: null,
      lng: null,
      slots: ["BED"],
      minutesPerVisit: 30,
      carersPerVisit: 1,
      days,
    },
    carers,
  );
  assert.equal(nowhere.located, false);
  assert.equal(nowhere.verdict, "not yet");
});
