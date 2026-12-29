// The action registry (D79) on the demo database (DATABASE_URL), in
// organisations of its own: one function for forms and Assist, permissions,
// and nothing reaching across organisations.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { ACTIONS, describeAction, runAction, type Actor } from "./actions";
import { runProposal, toolsFor } from "./assist";
import { prisma } from "./db";
import { londonDay, londonMonday, londonTime, textingHours } from "./time";

const skip = !process.env.DATABASE_URL;
const agencies: string[] = [];
let me: Actor;
let packageId = "";
let theirPackageId = "";

before(async () => {
  if (skip) return;
  const stamp = Date.now();
  for (const n of [1, 2]) {
    const a = await prisma.agency.create({
      data: {
        name: `Actions test ${n}`,
        packages: { create: { kind: "CARE_RECEIVER", name: `Pkg ${n}` } },
        users: {
          create: {
            email: `actions-${n}-${stamp}@test.invalid`,
            name: "Test",
            role: "COORDINATOR",
          },
        },
      },
      include: { packages: true, users: true },
    });
    agencies.push(a.id);
    if (n === 1) {
      me = a.users[0]!;
      packageId = a.packages[0]!.id;
    } else theirPackageId = a.packages[0]!.id;
  }
});
after(async () => {
  if (agencies.length)
    await prisma.agency.deleteMany({ where: { id: { in: agencies } } });
  await prisma.$disconnect();
});

const shift = (pkg = packageId) => ({
  packageId: pkg,
  date: "2030-07-04",
  start: "22:00",
  end: "06:00",
});
const audits = () =>
  prisma.auditEvent.findMany({
    where: { agencyId: me.agencyId },
    orderBy: { createdAt: "asc" },
  });

test(
  "a form and Assist make the same change, each with its own audit line, in UK time",
  { skip },
  async () => {
    const form = await runAction("create_shift", shift(), {
      user: me,
      via: "form",
    });
    const assist = await runProposal(me, {
      tool: "propose_create_shift",
      input: { ...shift(), carerId: null },
    });
    assert.ok(form.ok && assist.ok);
    const [a, b] = await Promise.all(
      [form, assist].map((r) =>
        prisma.shift.findUniqueOrThrow({ where: { id: r.id } }),
      ),
    );
    assert.equal(a!.startAt.toISOString(), "2030-07-04T21:00:00.000Z");
    assert.equal(a!.endAt.toISOString(), "2030-07-05T05:00:00.000Z");
    assert.deepEqual([b!.startAt, b!.endAt], [a!.startAt, a!.endAt]);
    assert.deepEqual(
      (await audits()).map((x) => x.action),
      ["shift.create", "assist.create_shift"],
    );
  },
);

test(
  "carers can't run changes, and another organisation's records can't be named",
  { skip },
  async () => {
    const before = await prisma.shift.count({
      where: { agencyId: { in: agencies } },
    });
    for (const [user, input] of [
      [{ ...me, role: "CARER" }, shift()],
      [me, shift(theirPackageId)],
      [me, { ...shift(), start: "25:00" }],
      [me, { ...shift(), jobRoleId: "not-theirs" }],
    ] as const)
      assert.equal(
        (await runAction("create_shift", input, { user, via: "form" })).ok,
        false,
      );
    assert.equal(
      await describeAction("create_shift", shift(theirPackageId), {
        user: me,
        via: "assist",
      }),
      null,
    );
    assert.equal(
      await prisma.shift.count({ where: { agencyId: { in: agencies } } }),
      before,
    );
    assert.equal(
      (await runAction("constructor", {}, { user: me, via: "form" })).ok,
      false,
    );
  },
);

test(
  "a confirmed change is refused once the person has lost access",
  { skip },
  async () => {
    await prisma.user.update({
      where: { id: me.id },
      data: { deactivatedAt: new Date() },
    });
    const r = await runProposal(me, {
      tool: "propose_create_shift",
      input: shift(),
    });
    assert.equal(r.ok, false);
    await prisma.user.update({
      where: { id: me.id },
      data: { deactivatedAt: null },
    });
  },
);

test("Assist only sees the changes a role allows, and none in a routine", () => {
  const names = (role: string, readOnly = false) =>
    toolsFor(role, readOnly).filter((t) => t.name.startsWith("propose_"));
  assert.equal(
    names("ADMIN").length,
    Object.values(ACTIONS).filter((a) => !a.hidden).length,
  );
  assert.equal(names("CARER").length, 0);
  assert.equal(names("ADMIN", true).length, 0);
});

test("UK days and hours, whatever the season", () => {
  assert.equal(
    londonTime("2030-01-04", "09:00")!.toISOString(),
    "2030-01-04T09:00:00.000Z",
  );
  assert.equal(londonDay(new Date("2030-07-04T23:30:00Z")), "2030-07-05");
  assert.equal(londonMonday(new Date("2030-07-07T12:00:00Z")), "2030-07-01");
  assert.equal(textingHours(new Date("2030-07-04T07:00:00Z")), true);
  assert.equal(textingHours(new Date("2030-07-04T19:00:00Z")), false);
  assert.equal(textingHours(new Date("2030-01-04T07:59:00Z")), false);
});
