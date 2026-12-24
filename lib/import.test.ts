import assert from "node:assert/strict";
import { test } from "node:test";

import { carerKey, readCarerImport, readPackages, readVisits } from "./import";

test("packages: logistics in, care-record columns left out and reported", () => {
  const r = readPackages(
    "Client Name,Type,Address,Postcode,Funder,Hourly rate,Key safe,Next of kin,Relationship,Diagnosis,Medication,Care notes\n" +
      "Mrs A.,Domiciliary,12 Oak Rd,s10 3jj,City council,24.50,1234,Helen A.,Daughter,Dementia,Donepezil,Likes tea\n" +
      "Oakwood House,Residential home,,S8 1PP,,abc,,,,,,\n" +
      "Mrs A.,,,,,,,,,,,\n",
  );
  assert.deepEqual(r.skippedColumns, ["Diagnosis", "Medication", "Care notes"]);
  assert.equal(r.rows.length, 1);
  const a = r.rows[0]!;
  assert.equal(a.kind, "CARE_RECEIVER");
  assert.equal(a.postcode, "S10 3JJ");
  assert.equal(a.hourlyRate, 24.5);
  assert.equal(a.accessInstructions, "1234");
  assert.deepEqual(a.keyPerson, {
    name: "Helen A.",
    relationship: "Daughter",
    phone: null,
    email: null,
  });
  assert.ok(
    !JSON.stringify(a).includes("Dementia"),
    "no care data in the draft",
  );
  assert.deepEqual(
    r.issues.map((i) => i.line),
    [3, 4],
  );
});

test("visits: times, overnight, and problems by line", () => {
  const r = readVisits(
    "Visit Date,Planned Start,Planned End,Service User,Carer\n02/12/2026,08:00,09:00,Mrs A.,Grace Miller\n02/12/2026,22:00,07:00,Oakwood House,\n31/02/2026,08:00,09:00,Mrs A.,\n02/12/2026,08:00,08:00,Mrs A.,\n",
  );
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0]!.startAt.getHours(), 8);
  assert.equal(
    r.rows[1]!.endAt.getTime() - r.rows[1]!.startAt.getTime(),
    9 * 3_600_000,
    "overnight runs into the next day",
  );
  assert.equal(r.rows[1]!.carer, null);
  assert.deepEqual(
    r.issues.map((i) => i.line),
    [4, 5],
  );
  assert.deepEqual(readVisits("Date,Client\n").missingColumns, [
    "Start",
    "End",
  ]);
});

test("carers: expiry dates come through", () => {
  const r = readCarerImport(
    "First name,Last name,Email,DBS expiry,Right to work expiry\nGrace,Miller,g@x.co,12/06/2028,\n",
  );
  assert.equal(r.rows[0]!.dbsExpiry?.getFullYear(), 2028);
  assert.equal(r.rows[0]!.rightToWorkExpiry, null);
});

test("carer keys match names and emails loosely", () => {
  assert.equal(carerKey("  Grace   Miller "), "grace miller");
});

test("a held file never keeps care-record columns", async () => {
  const { withoutCareColumns } = await import("./import");
  const out = withoutCareColumns(
    'Name,Diagnosis,Postcode,Medication\n"Mrs A.","Dementia",S10 3JJ,"Donepezil, 10mg"\n',
  );
  assert.equal(out, "Name,Postcode\nMrs A.,S10 3JJ\n");
  assert.equal(
    withoutCareColumns("Name,Postcode\nMrs A.,S1\n"),
    "Name,Postcode\nMrs A.,S1\n",
    "untouched when nothing to drop",
  );
});

test("held files keep values exactly (phone numbers, minus signs)", async () => {
  const { withoutCareColumns } = await import("./import");
  assert.equal(
    withoutCareColumns(
      "Name,Phone,Notes\nMrs A.,+44 7700 900123,x\nMr B.,-,y\n",
    ),
    "Name,Phone\nMrs A.,+44 7700 900123\nMr B.,-\n",
  );
});
