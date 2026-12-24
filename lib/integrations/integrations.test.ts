import assert from "node:assert/strict";
import { test } from "node:test";

import { IMPORT_KINDS } from "../import";
import { isDivision, parseFeed, ukDayKey } from "./bank-holidays";
import { CATEGORIES, INTEGRATIONS } from "./catalog";

test("parseFeed keeps well-formed GOV.UK events for known nations only", () => {
  const feed = {
    "england-and-wales": {
      events: [
        { date: "2026-12-25", title: "Christmas Day" },
        { date: "25/12/2026", title: "Bad" },
        { title: "No date" },
      ],
    },
    scotland: { events: [{ date: "2026-11-30", title: "St Andrew’s Day" }] },
    atlantis: { events: [{ date: "2026-01-01", title: "Nope" }] },
  };
  assert.deepEqual(parseFeed(feed), [
    {
      division: "england-and-wales",
      date: "2026-12-25",
      title: "Christmas Day",
    },
    { division: "scotland", date: "2026-11-30", title: "St Andrew’s Day" },
  ]);
  assert.deepEqual(parseFeed(null), []);
  assert.deepEqual(parseFeed("junk"), []);
});

test("isDivision accepts only the three nations", () => {
  assert.ok(isDivision("scotland"));
  assert.ok(!isDivision("toString"));
  assert.ok(!isDivision("wales"));
});

test("ukDayKey uses UK time, so a late-evening shift in summer stays on its day", () => {
  assert.equal(ukDayKey(new Date("2026-08-30T23:30:00Z")), "2026-08-31"); // 00:30 BST on the bank holiday
  assert.equal(ukDayKey(new Date("2026-12-24T23:30:00Z")), "2026-12-24"); // GMT
});

test("the catalog never claims a connection that doesn't exist", () => {
  const keys = INTEGRATIONS.map((i) => i.key);
  assert.equal(new Set(keys).size, keys.length, "keys are unique");
  const categories = new Set(CATEGORIES.map((c) => c.id));
  for (const i of INTEGRATIONS) {
    assert.ok(categories.has(i.category), `${i.key} has a known category`);
    if (i.availability === "file")
      assert.ok(
        IMPORT_KINDS.some((k) => k.kind === i.importKind),
        `${i.key} names a real import`,
      );
  }
  // Care-records systems are by file until a real API connection is built.
  assert.ok(
    INTEGRATIONS.filter((i) => i.category === "care-records").every(
      (i) => i.availability !== "live",
    ),
  );
  assert.deepEqual(
    INTEGRATIONS.filter((i) => i.availability === "live")
      .map((i) => i.key)
      .sort(),
    [
      "aultrum-id",
      "bank-holidays",
      "carer-app",
      "gateway",
      "peak",
      "postcodes",
    ],
  );
});
