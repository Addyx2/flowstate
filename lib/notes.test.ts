// Notepads (D61) on the demo database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import {
  createNote,
  deleteNote,
  NoteError,
  noteSchema,
  notesFor,
  updateNote,
} from "./notes";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test("a note needs words, and stays short", () => {
  assert.equal(noteSchema.safeParse({ body: "  " }).success, false);
  assert.equal(noteSchema.safeParse({ body: "x".repeat(1001) }).success, false);
  const ok = noteSchema.parse({ body: " Ring the council ", title: "" });
  assert.equal(ok.body, "Ring the council");
  assert.equal(ok.title, null);
  assert.equal(ok.share, "everyone");
});

test(
  "notes are seen by the people they're shared with, and changed only by their author",
  { skip },
  async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { email: "admin@flowstate.demo" },
    });
    const agencyId = admin.agencyId;
    const tag = Date.now().toString(36);
    const [a, b] = await Promise.all(
      ["A", "B"].map((n) =>
        prisma.user.create({
          data: {
            agencyId,
            email: `note-${n}-${tag}@test.invalid`,
            name: `Note ${n} ${tag}`,
            role: "COORDINATOR",
          },
        }),
      ),
    );
    const ua = { ...a, role: "COORDINATOR" };
    const ub = { ...b, role: "COORDINATOR" };
    const created: string[] = [];
    try {
      const priv = await createNote(
        ua,
        noteSchema.parse({ body: `private ${tag}`, share: "me" }),
      );
      const toB = await createNote(
        ua,
        noteSchema.parse({
          body: `for B ${tag}`,
          share: "people",
          with: [b.id],
        }),
      );
      const all = await createNote(
        ub,
        noteSchema.parse({ body: `everyone ${tag}`, title: "Hello" }),
      );
      created.push(priv.id, toB.id, all.id);

      const seenByB = (await notesFor(ub)).map((n) => n.id);
      assert.ok(seenByB.includes(toB.id) && seenByB.includes(all.id));
      assert.ok(!seenByB.includes(priv.id), "a private note stays private");
      assert.deepEqual(
        (await notesFor(ub, "shared"))
          .filter((n) => created.includes(n.id))
          .map((n) => n.id),
        [toB.id],
      );
      assert.ok((await notesFor(admin, "all")).some((n) => n.id === all.id));
      assert.ok(
        !(await notesFor(admin, "all")).some((n) => n.id === toB.id),
        "not shared with the admin",
      );

      await assert.rejects(
        updateNote(ub, toB.id, noteSchema.parse({ body: "hijack" })),
        NoteError,
      );
      await assert.rejects(deleteNote(ub, toB.id), NoteError);
      await assert.rejects(
        createNote(
          ua,
          noteSchema.parse({ body: "x", share: "people", with: [] }),
        ),
        /Choose who/,
      );
      const carer = await prisma.user.findFirst({
        where: { agencyId, role: "CARER" },
      });
      if (carer)
        await assert.rejects(
          createNote(
            ua,
            noteSchema.parse({ body: "x", share: "people", with: [carer.id] }),
          ),
          /your office/,
        );

      await updateNote(
        ua,
        toB.id,
        noteSchema.parse({ body: `now everyone ${tag}` }),
      );
      assert.ok((await notesFor(admin)).some((n) => n.id === toB.id));
      await deleteNote({ ...admin, role: "ADMIN" }, all.id); // an admin can tidy up
      assert.equal(await prisma.note.count({ where: { id: all.id } }), 0);
    } finally {
      await prisma.note.deleteMany({ where: { id: { in: created } } });
      await prisma.auditEvent.deleteMany({
        where: { agencyId, targetId: { in: created } },
      });
      await prisma.user.deleteMany({ where: { id: { in: [a.id, b.id] } } });
    }
  },
);
