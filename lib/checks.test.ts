import assert from "node:assert/strict";
import { test } from "node:test";

import { bestCheck, complianceRows, expiryState } from "./checks";
import { milesBetween } from "./geo";

const now = new Date("2026-11-26T10:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000);

test("expiry states", () => {
  assert.equal(expiryState(null, now), "MISSING");
  assert.equal(expiryState({ expiresAt: null }, now), "OK");
  assert.equal(expiryState({ expiresAt: inDays(-1) }, now), "EXPIRED");
  assert.equal(expiryState({ expiresAt: inDays(30) }, now), "DUE_SOON");
  assert.equal(expiryState({ expiresAt: inDays(200) }, now), "OK");
});

test("distance", () => {
  assert.equal(milesBetween({ lat: null, lng: 1 }, { lat: 1, lng: 1 }), null);
  const d = milesBetween(
    { lat: 53.38, lng: -1.47 },
    { lat: 53.48, lng: -2.24 },
  )!; // ~ Sheffield to Manchester
  assert.ok(d > 30 && d < 36, `got ${d}`);
});

test("a renewed check wins over the expired one it replaces, whatever order they come in", () => {
  const old = {
    id: "a",
    kind: "DBS",
    name: "Enhanced DBS",
    expiresAt: new Date("2025-01-01"),
  };
  const renewed = {
    id: "b",
    kind: "DBS",
    name: "Enhanced DBS",
    expiresAt: new Date("2029-01-01"),
  };
  const forever = {
    id: "c",
    kind: "RIGHT_TO_WORK",
    name: "Right to work",
    expiresAt: null,
  };
  const dated = {
    id: "d",
    kind: "RIGHT_TO_WORK",
    name: "Right to work",
    expiresAt: new Date("2030-01-01"),
  };
  assert.equal(bestCheck([old, renewed], "DBS")?.id, "b");
  assert.equal(bestCheck([renewed, old], "DBS")?.id, "b");
  assert.equal(
    bestCheck([dated, forever], "RIGHT_TO_WORK")?.id,
    "c",
    "no expiry outlasts a date",
  );
  assert.equal(bestCheck([forever, dated], "RIGHT_TO_WORK")?.id, "c");
  const t1 = {
    id: "e",
    kind: "TRAINING",
    name: "Moving and handling",
    expiresAt: new Date("2025-06-01"),
  };
  const t2 = {
    id: "f",
    kind: "TRAINING",
    name: "First aid",
    expiresAt: new Date("2029-06-01"),
  };
  assert.equal(
    bestCheck([t1, t2], "TRAINING", "Moving and handling")?.id,
    "e",
    "training matches by course",
  );
  assert.equal(bestCheck([old], "RIGHT_TO_WORK"), undefined);
});

test("the compliance list puts what blocks bookings first and covers role training", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  const d = (s: string) => new Date(`${s}T00:00:00`);
  const carers = [
    {
      id: "ok",
      firstName: "Ana",
      lastName: "Ok",
      status: "ACTIVE",
      jobTitle: "Care assistant",
      checks: [
        {
          id: "1",
          kind: "DBS",
          name: "Enhanced DBS",
          expiresAt: d("2029-01-01"),
        },
        {
          id: "2",
          kind: "RIGHT_TO_WORK",
          name: "Right to work",
          expiresAt: null,
        },
        {
          id: "3",
          kind: "TRAINING",
          name: "Moving and handling",
          expiresAt: d("2027-01-10"),
        }, // due in ~42 days
      ],
    },
    {
      id: "bad",
      firstName: "Ben",
      lastName: "Late",
      status: "ACTIVE",
      jobTitle: "care assistant",
      checks: [
        {
          id: "4",
          kind: "DBS",
          name: "Enhanced DBS",
          expiresAt: d("2026-10-01"),
        }, // expired
      ],
    },
    {
      id: "new",
      firstName: "Cat",
      lastName: "New",
      status: "ONBOARDING",
      jobTitle: null,
      checks: [],
    },
    {
      id: "gone",
      firstName: "Dan",
      lastName: "Gone",
      status: "INACTIVE",
      jobTitle: null,
      checks: [],
    },
  ];
  const roles = [
    { name: "Care assistant", requiredTraining: ["Moving and handling"] },
  ];
  const rows = complianceRows(
    carers,
    roles,
    new Map([["bad", d("2026-11-30")]]),
    now,
  );
  assert.ok(
    !rows.some((r) => r.carerId === "gone"),
    "inactive carers are left out",
  );
  assert.deepEqual(
    rows.slice(0, 2).map((r) => [r.carer, r.item, r.state, r.blocksBooking]),
    [
      ["Ben Late", "Enhanced DBS", "EXPIRED", true],
      ["Ben Late", "Right to work", "MISSING", true],
    ],
  );
  const benTraining = rows.find(
    (r) => r.carerId === "bad" && r.kind === "TRAINING",
  );
  assert.equal(
    benTraining?.state,
    "MISSING",
    "role matched case-insensitively",
  );
  assert.equal(
    rows.find((r) => r.carerId === "new" && r.item === "Enhanced DBS")
      ?.blocksBooking,
    false,
    "onboarding carers can't be booked anyway",
  );
  const anaTraining = rows.find(
    (r) => r.carerId === "ok" && r.kind === "TRAINING",
  )!;
  assert.equal(anaTraining.state, "DUE_SOON");
  assert.equal(anaTraining.daysLeft, 42);
  assert.equal(rows.at(-1)?.state, "OK");
  assert.equal(
    rows.find((r) => r.carerId === "bad")?.nextShift?.getTime(),
    d("2026-11-30").getTime(),
  );
});
