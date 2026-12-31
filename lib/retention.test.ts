import assert from "node:assert/strict";
import { test } from "node:test";

import { readAccess } from "./access";
import { caseSchema, closeCase, openCase, ProfileError, visibleCases } from "./carer-profile";
import { prisma } from "./db";
import { cleanUp } from "./retention";

const skip = process.env.DATABASE_URL ? false : "needs DATABASE_URL";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

test("privacy: clean-up, home access and staff records", { skip }, async (t) => {
  const tag = `${Date.now()}`;
  const agencyId = (await prisma.agency.create({ data: { name: `Privacy test ${tag}` } })).id;
  const person = (role: "ADMIN" | "COORDINATOR", n: string) =>
    prisma.user.create({ data: { agencyId, role, name: n, email: `${n}-${tag}@example.test`, passwordHash: "x" } });
  try {
    const [admin, ada, ben] = [await person("ADMIN", "admin"), await person("COORDINATOR", "ada"), await person("COORDINATOR", "ben")];

    await t.test("old records go and recent ones stay", async () => {
      const event = (action: string, days: number) => prisma.auditEvent.create({ data: { agencyId, action, summary: "x", ip: "192.0.2.1", createdAt: daysAgo(days) } });
      const oldSignIn = await event("auth.login", 366);
      const newSignIn = await event("auth.login", 360);
      const oldChange = await event("shift.book", 366);
      const chat = async (days: number) => {
        const c = await prisma.assistConversation.create({ data: { agencyId, userId: admin.id, title: "x", pinned: true } });
        await prisma.$executeRaw`UPDATE "AssistConversation" SET "updatedAt" = ${daysAgo(days)} WHERE id = ${c.id}`;
        await prisma.assistAction.create({ data: { agencyId, userId: admin.id, tool: "x", input: {}, summary: "x", conversationId: c.id, createdAt: daysAgo(100) } });
        return c;
      };
      const oldChat = await chat(91);
      const newChat = await chat(2);
      const file = (status: string, days: number) => prisma.importSession.create({ data: { agencyId, createdById: admin.id, kind: "carers", payload: "name", totalRows: 1, status, createdAt: daysAgo(days) } });
      const unused = await file("CHECKED", 2);
      const fresh = await file("CHECKED", 0);

      assert.deepEqual(await cleanUp(new Date(), agencyId), { chats: 1, proposals: 1, imports: 1, texts: 0, signIns: 1, addresses: 1 });
      const events = await prisma.auditEvent.findMany({ where: { agencyId } });
      assert.equal(events.some((e) => e.id === oldSignIn.id), false);
      assert.equal(events.find((e) => e.id === newSignIn.id)?.ip, "192.0.2.1");
      assert.equal(events.find((e) => e.id === oldChange.id)?.ip, null, "the change stays, its address goes");
      const chats = (await prisma.assistConversation.findMany({ where: { agencyId } })).map((c) => c.id);
      assert.deepEqual([chats.includes(oldChat.id), chats.includes(newChat.id)], [false, true]);
      assert.equal(await prisma.assistAction.count({ where: { conversationId: newChat.id } }), 1, "a chat in use keeps its proposals");
      const files = (await prisma.importSession.findMany({ where: { agencyId } })).map((f) => f.id);
      assert.deepEqual([files.includes(unused.id), files.includes(fresh.id)], [false, true]);
    });

    await t.test("each look at how to get into a home is logged, and stays in the organisation", async () => {
      const pkg = await prisma.package.create({ data: { agencyId, kind: "CARE_RECEIVER", name: "Mrs T.", accessInstructions: "Key safe by the door" } });
      assert.equal(await readAccess(ada, pkg.id), "Key safe by the door");
      const log = await prisma.auditEvent.findMany({ where: { agencyId, action: "package.access.view" } });
      assert.deepEqual(log.map((e) => [e.actorId, e.targetId]), [[ada.id, pkg.id]]);
      assert.equal(log[0]!.summary.includes("Key safe"), false, "the log never holds the instructions");
      await assert.rejects(readAccess({ ...ada, agencyId: "another" }, pkg.id));
      await assert.rejects(readAccess({ ...ada, email: "\u0000" }, pkg.id), "a look that can't be logged isn't allowed");
    });

    await t.test("absence, disciplinary and grievance cases: admins and whoever opened them", async () => {
      const carer = await prisma.carer.create({ data: { agencyId, firstName: "Cy", lastName: tag, status: "ACTIVE" } });
      const open = (kind: string) => openCase(ada, carer.id, caseSchema.parse({ kind, title: kind }));
      const hidden = await open("GRIEVANCE");
      await open("ABSENCE");
      await open("DISCIPLINARY");
      await open("SUPERVISION");
      const seen = async (u: typeof ada) => (await prisma.carerCase.findMany({ where: { carerId: carer.id, ...visibleCases(u) } })).length;
      assert.deepEqual([await seen(admin), await seen(ada), await seen(ben)], [4, 4, 1]);
      await assert.rejects(closeCase(ben, hidden.id, "x"), ProfileError);
      assert.equal((await closeCase(admin, hidden.id, "Settled")).status, "CLOSED");
    });
  } finally {
    await prisma.agency.delete({ where: { id: agencyId } });
  }
});
