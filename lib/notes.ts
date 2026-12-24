// Notepads (D61): coordinators' notes on the Watchboard, shared with everyone
// in the office or with chosen people. Office notes only — "ring the council
// back", "Mark off Friday" — never how someone receiving care is (scope.md).
import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { recordAudit, type AuditActor } from "./audit";
import { prisma } from "./db";

export const NOTE_LIMITS = { title: 80, body: 1000 } as const;

export class NoteError extends Error {}

export const noteSchema = z.object({
  title: z
    .string()
    .trim()
    .max(
      NOTE_LIMITS.title,
      `Keep the title under ${NOTE_LIMITS.title} characters`,
    )
    .optional()
    .transform((v) => (v ? v : null)),
  body: z
    .string()
    .trim()
    .min(1, "Write something on the note")
    .max(
      NOTE_LIMITS.body,
      `Keep the note under ${NOTE_LIMITS.body} characters`,
    ),
  /** "everyone", "people" (only `with`) or "me". */
  share: z.enum(["everyone", "people", "me"]).default("everyone"),
  with: z.array(z.string()).default([]),
});
export type NoteInput = z.infer<typeof noteSchema>;

/** Reads a note form (the people to share with are repeated `with` fields). */
export function parseNoteForm(form: FormData) {
  return noteSchema.safeParse({
    title: form.get("title") ?? undefined,
    body: form.get("body") ?? "",
    share: form.get("share") ?? undefined,
    with: form.getAll("with").map(String),
  });
}

type Viewer = AuditActor & { role: string };

/** Notes a person can see: their own, those shared with everyone, and those shared with them. */
export function visibleTo(
  user: Pick<Viewer, "id" | "agencyId">,
): Prisma.NoteWhereInput {
  return {
    agencyId: user.agencyId,
    OR: [
      { authorId: user.id },
      { everyone: true },
      { shares: { some: { userId: user.id } } },
    ],
  };
}

export const noteInclude = {
  author: { select: { id: true, name: true } },
  shares: { include: { user: { select: { id: true, name: true } } } },
} satisfies Prisma.NoteInclude;

export type NoteWithPeople = Prisma.NoteGetPayload<{
  include: typeof noteInclude;
}>;

/** Office people (not carers) in the same organisation, so a note is only ever shared inside it. */
async function officePeople(agencyId: string, ids: string[], authorId: string) {
  const wanted = [...new Set(ids)].filter((id) => id !== authorId);
  if (!wanted.length) return [];
  const people = await prisma.user.findMany({
    where: {
      id: { in: wanted },
      agencyId,
      role: { in: ["ADMIN", "COORDINATOR"] },
      deactivatedAt: null,
    },
    select: { id: true },
  });
  if (people.length !== wanted.length)
    throw new NoteError("Choose people from your office");
  return people.map((p) => p.id);
}

function shareFields(input: NoteInput) {
  if (input.share === "people" && input.with.length === 0)
    throw new NoteError(
      "Choose who to share it with, or share it with everyone",
    );
  return { everyone: input.share === "everyone" };
}

function describe(input: NoteInput, people: number) {
  return input.share === "everyone"
    ? "shared with everyone"
    : input.share === "people"
      ? `shared with ${people} ${people === 1 ? "person" : "people"}`
      : "kept private";
}

export async function createNote(actor: AuditActor, input: NoteInput) {
  const fields = shareFields(input);
  const people =
    input.share === "people"
      ? await officePeople(actor.agencyId, input.with, actor.id)
      : [];
  const note = await prisma.note.create({
    data: {
      agencyId: actor.agencyId,
      authorId: actor.id,
      title: input.title,
      body: input.body,
      ...fields,
      shares: { create: people.map((userId) => ({ userId })) },
    },
  });
  await recordAudit(actor, {
    action: "note.create",
    summary: `Wrote a note${note.title ? ` "${note.title}"` : ""}, ${describe(input, people.length)}`,
    targetType: "Note",
    targetId: note.id,
  });
  return note;
}

async function ownNote(actor: Viewer, id: string, admin = false) {
  const note = await prisma.note.findFirst({
    where: { id, agencyId: actor.agencyId },
  });
  if (!note) throw new NoteError("Note not found");
  if (note.authorId !== actor.id && !(admin && actor.role === "ADMIN"))
    throw new NoteError("Only the person who wrote a note can change it");
  return note;
}

export async function updateNote(actor: Viewer, id: string, input: NoteInput) {
  await ownNote(actor, id);
  const fields = shareFields(input);
  const people =
    input.share === "people"
      ? await officePeople(actor.agencyId, input.with, actor.id)
      : [];
  const note = await prisma.note.update({
    where: { id },
    data: {
      title: input.title,
      body: input.body,
      ...fields,
      shares: { deleteMany: {}, create: people.map((userId) => ({ userId })) },
    },
  });
  await recordAudit(actor, {
    action: "note.update",
    summary: `Changed a note${note.title ? ` "${note.title}"` : ""}, ${describe(input, people.length)}`,
    targetType: "Note",
    targetId: note.id,
  });
  return note;
}

/** The author, or an admin tidying up, can delete a note. */
export async function deleteNote(actor: Viewer, id: string) {
  const note = await ownNote(actor, id, true);
  await prisma.note.delete({ where: { id: note.id } });
  await recordAudit(actor, {
    action: "note.delete",
    summary: `Deleted a note${note.title ? ` "${note.title}"` : ""}`,
    targetType: "Note",
    targetId: note.id,
  });
}

export type NoteFilter = "all" | "mine" | "shared";

export async function notesFor(
  user: Pick<Viewer, "id" | "agencyId">,
  filter: NoteFilter = "all",
  take?: number,
): Promise<NoteWithPeople[]> {
  const where: Prisma.NoteWhereInput =
    filter === "mine"
      ? { agencyId: user.agencyId, authorId: user.id }
      : filter === "shared"
        ? { AND: [visibleTo(user), { authorId: { not: user.id } }] }
        : visibleTo(user);
  return prisma.note.findMany({
    where,
    include: noteInclude,
    orderBy: { updatedAt: "desc" },
    take,
  });
}

/** Who a note is shared with, in words: "Shared with everyone", "Private", "Shared with you, Tom". */
export function sharedWith(note: NoteWithPeople, viewerId: string): string {
  if (note.everyone) return "Shared with everyone";
  if (!note.shares.length) return "Private";
  const names = note.shares.map((s) =>
    s.user.id === viewerId ? "you" : s.user.name.split(" ")[0],
  );
  return `Shared with ${names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", ")}`;
}
