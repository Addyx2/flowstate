import assert from "node:assert/strict";
import { test } from "node:test";

import {
  areaOf,
  areaWhere,
  AUDIT_AREAS,
  auditCsv,
  isAuditArea,
  isSensitive,
} from "./audit-format";

test("every action prefix belongs to exactly one area", () => {
  const prefixes = AUDIT_AREAS.flatMap((a) => a.prefixes as readonly string[]);
  assert.equal(new Set(prefixes).size, prefixes.length);
  // Every action Flowstate records today has an area.
  for (const action of [
    "auth.login",
    "auth.aultrum_link",
    "user.role",
    "agency.two_step",
    "carer.import",
    "check.add",
    "package.create",
    "team.add",
    "keyperson.add",
    "shift.book",
    "rota.generate",
    "request.decide",
    "link.create",
    "praise.link",
    "signal.feedback",
    "import.visits",
    "assist.book_shift",
    "routine.run",
    "directive.watch",
    "pushbot.start",
    "pushbot.booked",
    "element.on",
    "invoice.issued",
    "payroll.export",
    "bid.won",
    "supply.book",
    "integration.bank-holidays",
    "settings.audit_export",
  ]) {
    assert.ok(
      AUDIT_AREAS.some((a) => a.label === areaOf(action)),
      action,
    );
  }
  assert.equal(areaOf("shift.cancel"), "Shifts");
});

test("an area filters on its prefixes with a dot, so 'user' doesn't catch 'username.x'", () => {
  assert.deepEqual(areaWhere("organisation"), {
    OR: [
      { action: { startsWith: "user." } },
      { action: { startsWith: "agency." } },
    ],
  });
  assert.deepEqual(areaWhere(null), {});
  assert.ok(isAuditArea("shifts"));
  assert.ok(!isAuditArea("toString"));
  assert.ok(!isAuditArea(null));
});

test("the CSV is safe to open in a spreadsheet", () => {
  const csv = auditCsv([
    {
      createdAt: new Date("2026-11-29T10:00:00Z"),
      actorEmail: null,
      action: "link.response",
      summary: '=HYPERLINK("x") said "yes", thanks',
      targetType: "Link",
      targetId: "l1",
      ip: null,
    },
  ]);
  const [header, row] = csv.trim().split("\r\n");
  assert.equal(
    header,
    "timestamp,who,area,action,what_happened,target_type,target_id,ip",
  );
  assert.ok(
    row.startsWith(
      "2026-11-29T10:00:00.000Z,System,Links and praise,link.response,",
    ),
  );
  assert.ok(row.includes(`"'=HYPERLINK(""x"") said ""yes"", thanks"`), row);
  assert.ok(isSensitive("user.role") && !isSensitive("shift.book"));
});
