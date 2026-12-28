import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import { runElementAction } from "./elements-actions";
import { handleElementsWebhook } from "./elements-events";
import { finishInbox, inboxFor, sendToInbox } from "./inbox";
import { daySummary, setupSteps } from "./setup";
import { addDays, londonDay, londonTime } from "./time";

const skip = !process.env.DATABASE_URL;
const tag = `in${Date.now().toString(36)}`;
let agencyId = "";
const people: { id: string; agencyId: string; role: string }[] = [];

before(async () => {
  if (skip) return;
  delete process.env.RESEND_API_KEY;
  agencyId = (await prisma.agency.create({ data: { name: `Inbox ${tag}` } })).id;
  for (const role of ["ADMIN", "COORDINATOR"] as const)
    people.push(
      await prisma.user.create({
        data: { agencyId, email: `${tag}-${role}@example.test`, name: role, role },
      }),
    );
  await prisma.elementInstall.create({
    data: { agencyId, module: "gateway", installationId: tag },
  });
});
after(async () => {
  if (agencyId) await prisma.agency.delete({ where: { id: agencyId } });
  await prisma.$disconnect();
});

test("the headline says setup steps left, and never 'nothing waiting' above them", () => {
  assert.equal(
    daySummary({ visits: 3, open: 0, inbox: 0, stepsLeft: 2 }),
    "Three visits today, two setup steps left.",
  );
  assert.equal(
    daySummary({ visits: 0, open: 0, inbox: 0, stepsLeft: 1 }),
    "One setup step left.",
  );
  assert.equal(
    daySummary({ visits: 0, open: 0, inbox: 0, stepsLeft: 0 }),
    "No visits today, nothing waiting on you.",
  );
});

test("one person's item is theirs alone; anyone can finish the office's; sending again reopens it", { skip }, async () => {
  const [admin, coordinator] = people as [typeof people[0], typeof people[0]];
  await sendToInbox(agencyId, { key: "a", from: "office", title: "For one", userId: coordinator.id });
  const shared = await sendToInbox(agencyId, { key: "b", from: "office", title: "For anyone", urgent: true, href: "https://elsewhere.test" });
  assert.deepEqual((await inboxFor(admin)).map((i) => i.title), ["For anyone"]);
  const theirs = await inboxFor(coordinator);
  assert.deepEqual(theirs.map((i) => i.title), ["For anyone", "For one"]);
  assert.equal(theirs[0]!.href, null, "only pages in Flowstate");
  assert.equal(await finishInbox(admin, theirs[1]!.id), null);
  assert.ok(await finishInbox(admin, shared!));
  assert.equal((await inboxFor(coordinator)).length, 1);
  await sendToInbox(agencyId, { key: "b", from: "office", title: "For anyone, again" });
  assert.equal((await inboxFor(admin))[0]!.title, "For anyone, again");
  assert.ok((await setupSteps(admin)).some((s) => s.key === "people" && s.done));
  assert.ok(!(await setupSteps(coordinator)).some((s) => s.key === "people"));
});

test("Gateway can ask for cover, which waits for the office, and nothing else", { skip }, async () => {
  const installation = { id: tag, tenantId: agencyId };
  const carer = await prisma.carer.create({
    data: { agencyId, firstName: "Gate", lastName: tag, status: "ACTIVE" },
  });
  const pkg = await prisma.package.create({
    data: { agencyId, kind: "CARE_RECEIVER", name: tag },
  });
  const day = addDays(londonDay(new Date()), 2);
  const shift = await prisma.shift.create({
    data: { agencyId, packageId: pkg.id, carerId: carer.id, status: "BOOKED", startAt: londonTime(day, "09:00")!, endAt: londonTime(day, "10:00")! },
  });
  const ask = { id: "1", action: "request_cover", installation, input: { personId: carer.id, day } };
  assert.ok((await runElementAction(ask)).ok);
  assert.ok((await runElementAction(ask)).ok);
  assert.equal(await prisma.shiftRequest.count({ where: { shiftId: shift.id, kind: "SWAP", status: "PENDING" } }), 1);
  assert.equal((await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } })).status, "BOOKED");
  assert.equal(await prisma.auditEvent.count({ where: { agencyId, action: "element.request" } }), 1);
  for (const [bad, status] of [
    [{ ...ask, action: "cancel_shift" }, 422],
    [{ ...ask, installation: { ...installation, id: "other" } }, 404],
    [{ ...ask, input: { personId: "someone-else", day } }, 404],
  ] as const) {
    const r = await runElementAction(bad);
    assert.equal(!r.ok && r.status, status);
  }
  await handleElementsWebhook({ id: `${tag}-e`, type: "gateway.message.left", installation: { ...installation, module: "gateway" }, data: { name: "Helen A.", message: "Please ring me" } });
  assert.ok((await inboxFor(people[0]!)).some((i) => i.title === "Message from Helen A.: Please ring me"));
});
