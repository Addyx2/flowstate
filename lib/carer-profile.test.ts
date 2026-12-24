// Carer profiles (D62): the readiness score, and cases and comments on the demo database.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  addComment,
  caseSchema,
  closeCase,
  openCase,
  ProfileError,
  removeComment,
} from "./carer-profile";
import { genderFit } from "./gender";
import {
  carerShiftScores,
  rapportLevel,
  readinessLevel,
  scoreShift,
} from "./qualifiers";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

const base = {
  blockers: [],
  trainingGaps: [],
  readiness: [],
  rapport: 75,
  onTeam: true,
  lateRate: 0.05,
  timeOff: false,
};

test("a shift's readiness score explains every point it takes off", () => {
  assert.deepEqual(scoreShift(base), {
    score: 100,
    level: "Excellent",
    reasons: [],
    good: ["strong rapport here"],
  });
  const blocked = scoreShift({
    ...base,
    blockers: ["Enhanced DBS expired by then"],
  });
  assert.equal(blocked.score, 0);
  assert.equal(blocked.level, "Blocked");
  const tired = scoreShift({
    ...base,
    readiness: ["only 8.0 hours' rest before it"],
    rapport: null,
    onTeam: false,
  });
  assert.equal(tired.score, 70);
  assert.equal(tired.level, "Fair");
  assert.deepEqual(tired.reasons, [
    "only 8.0 hours' rest before it",
    "first time at this Package",
  ]);
  const risky = scoreShift({
    ...base,
    trainingGaps: ["Medication awareness"],
    rapport: 20,
    lateRate: 0.5,
  });
  assert.equal(risky.score, 50);
  assert.equal(risky.level, "Poor");
  assert.equal(
    scoreShift({ ...base, timeOff: true, trainingGaps: ["a", "b", "c"] }).score,
    0,
    "never below zero",
  );
});

test("a preferred carer gender turns a mismatch orange, and a match changes nothing (D64)", () => {
  const mismatch = scoreShift({
    ...base,
    gender: { fit: "mismatch", preference: "Female" },
  });
  assert.equal(mismatch.level, "Fair");
  assert.deepEqual(mismatch.reasons, ["this person prefers a female carer"]);
  assert.equal(
    scoreShift({ ...base, gender: { fit: "match", preference: "Female" } })
      .score,
    100,
  );
  assert.equal(
    scoreShift({ ...base, gender: { fit: "unknown", preference: "Male" } })
      .score,
    90,
  );
  assert.equal(genderFit(null, "Male"), null);
  assert.equal(genderFit("Female", null), "unknown");
  assert.equal(genderFit("Female", "Non-binary"), "mismatch");
});

test(
  "cases open and close, comments belong to their author, and coming shifts are scored",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const coord = await prisma.user.findFirstOrThrow({
      where: { email: "coordinator@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    const carer = await prisma.carer.create({
      data: { agencyId, firstName: "Profile", lastName: tag, status: "ACTIVE" },
    });
    try {
      const c = await openCase(
        admin,
        carer.id,
        caseSchema.parse({
          kind: "SUPERVISION",
          title: "First supervision",
          dueOn: "2026-12-20",
        }),
      );
      assert.equal(c.status, "OPEN");
      assert.equal((await closeCase(admin, c.id, "Done")).status, "CLOSED");
      assert.equal(
        (await closeCase(admin, c.id, null)).status,
        "OPEN",
        "closing a closed case reopens it",
      );
      assert.equal(
        caseSchema.safeParse({ kind: "MEDICAL", title: "x" }).success,
        false,
        "no medical case type",
      );

      const note = await addComment(admin, carer.id, "Good with new clients");
      await assert.rejects(removeComment(coord, note.id), ProfileError);
      await removeComment(admin, note.id);
      assert.equal(
        await prisma.carerComment.count({ where: { carerId: carer.id } }),
        0,
      );

      // No checks on file: a booked shift is blocked by Compliance.
      const pkg = await prisma.package.create({
        data: { agencyId, kind: "CARE_RECEIVER", name: `Prof ${tag}` },
      });
      const start = new Date(Date.now() + 2 * 86_400_000);
      await prisma.shift.create({
        data: {
          agencyId,
          packageId: pkg.id,
          carerId: carer.id,
          startAt: start,
          endAt: new Date(start.getTime() + 3_600_000),
          status: "BOOKED",
        },
      });
      const [scored] = await carerShiftScores(agencyId, carer.id);
      assert.equal(scored?.level, "Blocked");
      assert.ok(scored!.reasons.some((r) => /DBS/.test(r)));
      await prisma.package.delete({ where: { id: pkg.id } });

      const actions = (
        await prisma.auditEvent.findMany({
          where: { agencyId, targetId: carer.id },
          select: { action: true },
        })
      ).map((a) => a.action);
      for (const a of [
        "carer.case.open",
        "carer.case.close",
        "carer.case.reopen",
        "carer.comment.add",
        "carer.comment.remove",
      ])
        assert.ok(actions.includes(a), a);
    } finally {
      await prisma.auditEvent.deleteMany({
        where: { agencyId, targetId: carer.id },
      });
      await prisma.carer.delete({ where: { id: carer.id } });
    }
  },
);

test("readiness and Rapport are words, never numbers (D66)", () => {
  assert.deepEqual([100, 95, 90, 80, 70, 55, 40].map(readinessLevel), [
    "Excellent",
    "Excellent",
    "Good",
    "Good",
    "Fair",
    "Fair",
    "Poor",
  ]);
  assert.equal(rapportLevel(90), "Best pals");
  assert.equal(rapportLevel(65), "Strong");
  assert.equal(rapportLevel(45), "Steady");
  assert.equal(rapportLevel(20), "Lacking");
  assert.equal(rapportLevel(70, 0), "New", "no visits together yet");
  assert.equal(rapportLevel(null), "New");
});
