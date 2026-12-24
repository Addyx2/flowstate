// Package types and their Residents / Patients (D59). The DB test uses the demo database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  addMember,
  addMemberContact,
  endMember,
  MemberError,
  memberSchema,
  membersOf,
  removeMember,
  setPackageKind,
  updateMember,
} from "./package-members";
import {
  HOME_VISIT_KINDS,
  MEMBER_FIELDS,
  PACKAGE_TYPES,
  packageHref,
  packageTypeBySlug,
  SETTING_KINDS,
} from "./package-types";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("every type has its own slug and page, and only care homes and hospices hold people", () => {
  assert.equal(
    new Set(PACKAGE_TYPES.map((t) => t.slug)).size,
    PACKAGE_TYPES.length,
  );
  assert.equal(
    new Set(PACKAGE_TYPES.map((t) => t.kind)).size,
    PACKAGE_TYPES.length,
  );
  for (const t of PACKAGE_TYPES)
    assert.equal(packageTypeBySlug(t.slug)?.kind, t.kind);
  assert.deepEqual(
    PACKAGE_TYPES.filter((t) => t.members)
      .map((t) => t.kind)
      .sort(),
    ["CARE_HOME", "HOSPICE"],
  );
  assert.equal(packageTypeBySlug("care-homes")?.members?.plural, "Residents");
  assert.equal(packageTypeBySlug("hospices")?.members?.plural, "Patients");
  assert.equal(packageHref({ id: "x" }), "/packages/x");
  assert.equal(
    HOME_VISIT_KINDS.length + SETTING_KINDS.length,
    PACKAGE_TYPES.length,
  );
  assert.ok(
    HOME_VISIT_KINDS.includes("CARE_RECEIVER") &&
      SETTING_KINDS.includes("CARE_HOME"),
  );
});

test("a resident or patient holds logistics only, in short fields", () => {
  assert.deepEqual([...MEMBER_FIELDS].sort(), [
    "endedOn",
    "language",
    "name",
    "preferredCarerGender",
    "room",
    "startedOn",
    "unit",
  ]);
  assert.equal(
    memberSchema.parse({ name: "Mrs A.", preferredCarerGender: "Female" })
      .preferredCarerGender,
    "Female",
  );
  assert.equal(
    memberSchema.parse({
      name: "Mrs A.",
      preferredCarerGender: "anything else",
    }).preferredCarerGender,
    null,
    "only a set choice is kept",
  );
  assert.equal(memberSchema.safeParse({ name: "" }).success, false);
  assert.equal(
    memberSchema.safeParse({ name: "Mrs A.", room: "x".repeat(21) }).success,
    false,
    "a room can't hold a note",
  );
  const ok = memberSchema.parse({
    name: " Mrs A. ",
    room: "",
    startedOn: "2026-12-01",
  });
  assert.equal(ok.name, "Mrs A.");
  assert.equal(ok.room, null);
  assert.equal(ok.startedOn?.toISOString(), "2026-12-01T00:00:00.000Z");
  // Unknown keys (a "needs" or "medication" field) are dropped, never stored.
  assert.equal(
    "medication" in memberSchema.parse({ name: "Mr B.", medication: "x" }),
    false,
  );
});

test(
  "patients are added, moved, discharged, brought back and removed, with their contacts",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    const hospice = await prisma.package.create({
      data: { agencyId, kind: "HOSPICE", name: `Hospice ${tag}` },
    });
    const home = await prisma.package.create({
      data: { agencyId, kind: "CARE_RECEIVER", name: `Home ${tag}` },
    });
    try {
      const p = await addMember(
        admin,
        hospice.id,
        memberSchema.parse({ name: "Mr K.", room: "Bed 2", unit: "Ward A" }),
      );
      await assert.rejects(
        addMember(admin, home.id, memberSchema.parse({ name: "Mrs X." })),
        MemberError,
        "a home visit has no patients",
      );

      await updateMember(
        admin,
        p.id,
        memberSchema.parse({ name: "Mr K.", room: "Bed 4", unit: "Ward B" }),
      );
      await addMemberContact(admin, p.id, {
        name: "Anna K.",
        relationship: "Daughter",
        phone: null,
        email: null,
      });
      let list = await membersOf(hospice);
      assert.equal(list.current.length, 1);
      assert.equal(list.current[0]!.room, "Bed 4");
      assert.equal(list.current[0]!.keyPersons[0]!.name, "Anna K.");

      await endMember(admin, p.id, new Date("2026-12-04T00:00:00Z"));
      list = await membersOf(hospice);
      assert.equal(list.current.length, 0);
      assert.equal(list.left.length, 1);
      await endMember(admin, p.id, null);
      assert.equal((await membersOf(hospice)).current.length, 1);

      // The type is a feature of the Package: it can change, but nobody is lost.
      await assert.rejects(
        setPackageKind(admin, hospice.id, "CARE_RECEIVER"),
        /still here/,
      );
      assert.equal(
        (await setPackageKind(admin, hospice.id, "CARE_HOME")).kind,
        "CARE_HOME",
      );
      await setPackageKind(admin, hospice.id, "HOSPICE");

      await removeMember(admin, p.id);
      assert.equal(
        await prisma.keyPerson.count({ where: { memberId: p.id } }),
        0,
        "their contacts go with them",
      );
      const audit = await prisma.auditEvent.findMany({
        where: { agencyId, targetId: hospice.id },
        select: { action: true },
      });
      for (const a of [
        "package.kind",
        "package.member.add",
        "package.member.update",
        "package.member.end",
        "package.member.return",
        "package.member.remove",
        "keyperson.add",
      ]) {
        assert.ok(
          audit.some((e) => e.action === a),
          a,
        );
      }
    } finally {
      await prisma.auditEvent.deleteMany({
        where: { agencyId, targetId: { in: [hospice.id, home.id] } },
      });
      await prisma.package.deleteMany({
        where: { id: { in: [hospice.id, home.id] } },
      });
    }
  },
);
