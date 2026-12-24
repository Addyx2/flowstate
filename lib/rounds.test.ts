// Rounds (D73) on the demo database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { evaluateWatch } from "./associate";
import { hideObjectIds, objectsSuffix, splitObjects } from "./object-kinds";
import { listObjects } from "./objects";
import {
  comingUp,
  createTask,
  createWatch,
  historyFor,
  logRound,
  setTaskDone,
} from "./rounds";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("picked objects travel with the message, and their ids are hidden when shown", () => {
  const text = `Who could cover?${objectsSuffix([
    { kind: "package", id: "abc123", label: "Mr D." },
    { kind: "carer", id: "def456", label: "Sarah Mensah" },
  ])}`;
  assert.match(text, /\[package:abc123\]/);
  assert.equal(
    hideObjectIds(text),
    "Who could cover?\n\nAbout: Mr D. · Sarah Mensah",
  );
});

test(
  "tasks and close watches go on your Rounds, on objects in your organisation only",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const tag = Date.now().toString(36);
    const user = await prisma.user.create({
      data: {
        agencyId: admin.agencyId,
        email: `rounds-${tag}@test.invalid`,
        name: `Rounds ${tag}`,
        role: "COORDINATOR",
      },
    });
    try {
      const [pkg] = await listObjects(admin.agencyId, "package");
      assert.ok(pkg);
      const task = await createTask(user, {
        title: "Ring the family",
        dueOn: new Date("2000-01-01T00:00:00Z"),
        objectKind: "package",
        objectId: pkg!.id,
      });
      assert.ok(task.ok);
      assert.equal(
        (
          await createTask(user, {
            title: "Not ours",
            objectKind: "package",
            objectId: "not-a-real-id",
          })
        ).ok,
        false,
      );

      assert.equal(
        (await createWatch(user, { watchType: "NOT_CHECKED_IN" })).ok,
        false,
      );
      const watch = await createWatch(user, {
        watchType: "NOT_CHECKED_IN",
        packageId: pkg!.id,
      });
      assert.ok(watch.ok);

      const rounds = await comingUp(user);
      assert.equal(rounds[0]!.type, "task");
      assert.equal(rounds[0]!.state, "overdue");
      assert.equal(rounds[0]!.object?.label, pkg!.label);
      assert.ok(
        rounds.some(
          (r) => r.type === "watch" && r.object?.label === pkg!.label,
        ),
      );

      assert.ok(task.ok && (await setTaskDone(user, task.id, true)));
      assert.equal(
        (await comingUp(user)).find((r) => r.type === "task")!.state,
        "done",
      );
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  },
);

test(
  "a close watch on check-ins fires for a visit that started without one",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const pkg = await prisma.package.findFirstOrThrow({
      where: { agencyId: admin.agencyId },
    });
    const carer = await prisma.carer.findFirstOrThrow({
      where: { agencyId: admin.agencyId },
    });
    const now = new Date();
    const shift = await prisma.shift.create({
      data: {
        agencyId: admin.agencyId,
        packageId: pkg.id,
        carerId: carer.id,
        status: "BOOKED",
        startAt: new Date(now.getTime() - 30 * 60_000),
        endAt: new Date(now.getTime() + 30 * 60_000),
      },
    });
    try {
      const w = {
        id: "w",
        agencyId: admin.agencyId,
        watchType: "NOT_CHECKED_IN",
        carerId: carer.id,
        packageId: pkg.id,
        value: null,
        createdAt: new Date(now.getTime() - 60 * 60_000),
      };
      assert.match((await evaluateWatch(w, now)) ?? "", /isn't checked in/);
      // A watch set after the visit started only looks forward.
      assert.equal(await evaluateWatch({ ...w, createdAt: now }, now), null);
    } finally {
      await prisma.shift.delete({ where: { id: shift.id } });
    }
  },
);

test("an unsent message goes back in the ask box with what it was about", () => {
  const objects = [
    { kind: "shift" as const, id: "s1", label: "Mr D., Thu 18:00 · evening" },
    { kind: "carer" as const, id: "c1", label: "Mark Ellis" },
  ];
  assert.deepEqual(
    splitObjects("Find cover\nplease" + objectsSuffix(objects)),
    { text: "Find cover\nplease", objects },
  );
  assert.deepEqual(splitObjects("Hi\n\nAbout: tomorrow"), {
    text: "Hi\n\nAbout: tomorrow",
    objects: [],
  });
});
