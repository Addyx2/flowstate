import assert from "node:assert/strict";
import { test } from "node:test";

import { careDetail } from "./care-detail";
import { textParts } from "./credits";
import { draftsFor, type ShiftNow } from "./shift-texts";
import { londonTime } from "./time";

const now = londonTime("2027-07-12", "12:00")!;
const person = (firstName: string) => ({ id: firstName, firstName, lastName: "T" });
const shift = (who: string | null, day = "2027-07-13", start = "08:00", end = "09:00", status = who ? "BOOKED" : "OPEN") =>
  ({ id: "s", status, carerId: who, carer: who ? person(who) : null, startAt: londonTime(day, start), endAt: londonTime(day, end), package: { name: "St Lukes Hospice" } }) as unknown as ShiftNow;
const say = (a: ShiftNow, b: ShiftNow) => draftsFor(a, b, now).map((d) => `${d.carer.id}: ${d.message}`);

test("a moved shift tells its carer the old time and the new, in UK time", () => {
  assert.deepEqual(say(shift("Ann"), shift("Ann", "2027-07-14", "10:00", "11:00")), [
    "Ann: your shift at St Lukes Hospice on Tue 13 Jul, 08:00 to 09:00, is now Wed 14 Jul, 10:00 to 11:00. Reply if you can't make it.",
  ]);
});

test("a hand-over tells both carers; taking someone off or cancelling tells the one", () => {
  assert.deepEqual(say(shift("Ann"), shift("Ben")), [
    "Ben: you're booked Tue 13 Jul, 08:00 to 09:00, at St Lukes Hospice. Reply if you can't make it.",
    "Ann: you're no longer booked Tue 13 Jul, 08:00 to 09:00, at St Lukes Hospice.",
  ]);
  assert.equal(say(shift("Ann"), shift(null)).length, 1);
  assert.match(say(shift("Ann"), { ...shift("Ann"), status: "CANCELLED" })[0]!, /has been cancelled/);
});

test("nobody is told when nothing changed for them, or it's already over", () => {
  assert.deepEqual(say(shift("Ann"), shift("Ann")), []);
  assert.deepEqual(say(shift(null), shift(null, "2027-07-14")), []);
  assert.deepEqual(say(shift("Ann", "2027-07-11"), shift(null, "2027-07-11")), []);
});

test("the words pass the care-detail check and stay plain, so they cost what's expected", () => {
  for (const d of draftsFor(shift("Ann"), shift("Ben"), now)) {
    assert.equal(careDetail(d.message), null);
    assert.equal(textParts(d.message), 1);
    assert.ok(/^[\x20-\x7e]*$/.test(d.message));
  }
});
