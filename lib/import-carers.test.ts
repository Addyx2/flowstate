import assert from "node:assert/strict";
import { test } from "node:test";

import { readCarers } from "./import-carers";

test("reads common spreadsheet headings and reports bad rows by line", () => {
  const { rows, problems } = readCarers(
    "Forename,Surname,E-mail,Mobile,Job Title,Post code\nGrace,Miller,grace@agency.co.uk,07700 900123,Care assistant,s10 2aa\nOnly,,x@y.z,,,\nAmy,Lee,not-an-email,,,\nGrace,Miller,grace@agency.co.uk,,,\n",
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    firstName: "Grace",
    lastName: "Miller",
    email: "grace@agency.co.uk",
    phone: "07700 900123",
    jobTitle: "Care assistant",
    postcode: "S10 2AA",
  });
  assert.deepEqual(
    problems.map((p) => p.line),
    [3, 4, 5],
  );
});

test("splits a single name column", () => {
  const { rows } = readCarers("Name,Email\nMary Anne Okoro,mary@x.co\n");
  assert.equal(rows[0]?.firstName, "Mary");
  assert.equal(rows[0]?.lastName, "Anne Okoro");
});
