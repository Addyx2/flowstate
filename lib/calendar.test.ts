import assert from "node:assert/strict";
import { test } from "node:test";

import { clashes, dropTimes, lanes, lineClashes, segment } from "./calendar";
import { londonTime } from "./time";

const at = (day: string, time: string) => londonTime(day, time)!;

test("a shift sits on its UK day and time, summer and winter", () => {
  for (const day of ["2027-01-12", "2027-07-13"])
    assert.deepEqual(segment(day, at(day, "00:30"), at(day, "08:00")), { from: 30, to: 480, before: false, after: false });
});

test("a night shift is split over two days, and one ending at midnight isn't", () => {
  const [a, b] = [at("2027-07-13", "22:00"), at("2027-07-14", "07:00")];
  assert.deepEqual(segment("2027-07-13", a, b), { from: 1320, to: 1440, before: false, after: true });
  assert.deepEqual(segment("2027-07-14", a, b), { from: 0, to: 420, before: true, after: false });
  assert.equal(segment("2027-07-15", a, b), null);
  assert.equal(segment("2027-07-14", a, at("2027-07-14", "00:00")), null);
});

test("overlapping shifts stack; back-to-back ones share a lane", () => {
  const { lane, count } = lanes([
    { id: "a", from: 60, to: 120 },
    { id: "b", from: 90, to: 150 },
    { id: "c", from: 120, to: 180 },
  ]);
  assert.equal(count, 2);
  assert.equal(lane.get("a"), lane.get("c"));
  assert.notEqual(lane.get("a"), lane.get("b"));
});

test("only the same carer's overlapping shifts clash", () => {
  const s = (id: string, carerId: string | null, from: string, to: string) => ({ id, carerId, startAt: at("2027-07-13", from), endAt: at("2027-07-13", to) });
  const found = clashes([s("a", "x", "09:00", "10:00"), s("b", "x", "09:30", "11:00"), s("c", "x", "11:00", "12:00"), s("d", "y", "09:00", "12:00"), s("e", null, "09:00", "12:00"), s("f", null, "09:00", "12:00")]);
  assert.deepEqual([...found.keys()].sort(), ["a", "b"]);
});

test("a repeating Sunday night clashes with Monday morning", () => {
  const l = (id: string, weekday: number, startTime: string, endTime: string) => ({ id, carerId: "x", weekday, startTime, endTime });
  assert.deepEqual([...lineClashes([l("a", 6, "22:00", "07:00"), l("b", 0, "06:00", "09:00"), l("c", 0, "09:00", "10:00")])].sort(), ["a", "b"]);
});

test("dragging keeps the length, moves in quarter hours, and forgives a small slip between rows", () => {
  const day = "2027-07-13";
  const s = { date: day, start: "22:00", end: "06:00" };
  const here = { day, fromDay: day, moved: 0, newRow: false };
  assert.deepEqual(dropTimes(s, { ...here, moved: 0.6 }), { date: day, start: "22:30", end: "06:30", changed: true });
  assert.equal(dropTimes(s, here).changed, false);
  assert.equal(dropTimes(s, { ...here, moved: 0.2, newRow: true }).changed, false);
  assert.deepEqual(dropTimes(s, { ...here, day: "2027-07-15" }), { date: "2027-07-15", start: "22:00", end: "06:00", changed: true });
  assert.equal(dropTimes(s, { ...here, moved: 9 }).start, "23:45", "it stays on its day");
  // Last night's shift, seen this morning, only changes hands.
  assert.equal(dropTimes(s, { day: "2027-07-14", fromDay: "2027-07-14", moved: 2, newRow: true }).changed, false);
});
