// Cases (D72) on the demo database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  addUpdate,
  caseForAssociate,
  CATEGORY,
  openCase,
  setStage,
  setStep,
  STEPS,
} from "./cases";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("every kind of case starts with steps, and the medication and safeguarding ones point to the care-records system", () => {
  for (const c of Object.keys(CATEGORY) as (keyof typeof CATEGORY)[])
    assert.ok(STEPS[c].length >= 3, c);
  for (const c of ["MEDICATION", "SAFEGUARDING", "ACCIDENT"] as const)
    assert.ok(
      STEPS[c].some((s) => /care-records system/.test(s)),
      c,
    );
  // Steps are prompts; they never claim to make anyone compliant.
  assert.ok(
    !Object.values(STEPS)
      .flat()
      .some((s) => /complian/i.test(s)),
  );
});

test(
  "a case runs from report to resolution, and resolving needs an outcome",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const shift = await prisma.shift.findFirstOrThrow({
      where: { agencyId: admin.agencyId, carerId: { not: null } },
    });
    const c = await openCase(admin, {
      category: "MEDICATION",
      severity: "HIGH",
      title: `Test case ${Date.now().toString(36)}`,
      shiftId: shift.id,
    });
    try {
      // The visit brings its Package and carer; the reporter owns it by default.
      assert.equal(c.packageId, shift.packageId);
      assert.equal(c.carerId, shift.carerId);
      assert.equal(c.ownerId, admin.id);
      assert.equal(c.stage, "REPORTED");

      const view = (await caseForAssociate(admin.agencyId, c.id))!;
      assert.equal(view.steps.length, STEPS.MEDICATION.length);
      assert.match(view.ref, /^C-\d{4}$/);

      await setStep(admin, view.steps[0].stepId, true);
      await addUpdate(admin, c.id, "Rang the carer at 08:20");
      await setStage(admin, c.id, "INVESTIGATING");
      await assert.rejects(setStage(admin, c.id, "RESOLVED"), /resolved/);
      const done = await setStage(
        admin,
        c.id,
        "RESOLVED",
        "Spot check booked; carer retrained",
      );
      assert.ok(done.resolvedAt);

      const after = (await caseForAssociate(admin.agencyId, c.id))!;
      assert.equal(after.steps.filter((s) => s.done).length, 1);
      assert.ok(
        after.timeline.some((t) => t.what === "Rang the carer at 08:20"),
      );

      // Another organisation can't see or touch it.
      assert.equal(await caseForAssociate("not-this-agency", c.id), null);
      await assert.rejects(
        addUpdate({ ...admin, agencyId: "not-this-agency" }, c.id, "x"),
      );
    } finally {
      await prisma.incident.delete({ where: { id: c.id } });
    }
  },
);
