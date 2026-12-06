import Link from "next/link";

import { NoteCard, NoteForm, notePane } from "@/components/notes";
import { cn, Page, PageHeader, Tabs } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { notesFor, type NoteFilter } from "@/lib/notes";

import { createNoteAction, deleteNoteAction, updateNoteAction } from "./actions";

export const metadata = { title: "Watchboard notepads" };

const FILTERS: { key: NoteFilter; label: string }[] = [
  { key: "all", label: "All notes" },
  { key: "mine", label: "Mine" },
  { key: "shared", label: "Shared with me" },
];

export default async function NotepadsPage({ searchParams }: { searchParams: Promise<{ show?: string; edit?: string; saved?: string }> }) {
  const user = await requireOffice();
  const sp = await searchParams;
  const filter: NoteFilter = FILTERS.some((f) => f.key === sp.show) ? (sp.show as NoteFilter) : "all";
  const [notes, people] = await Promise.all([
    notesFor(user, filter),
    prisma.user.findMany({
      where: { agencyId: user.agencyId, role: { in: ["ADMIN", "COORDINATOR"] }, deactivatedAt: null, id: { not: user.id } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const small = "text-[12px] text-note-muted hover:text-note-ink";

  return (
    <Page>
      <PageHeader
        eyebrow="WATCHBOARD // NOTEPADS"
        title="Notepads"
        intro="Notes for the office: share one with everyone, with chosen coordinators, or keep it to yourself."
        actions={
          <Link href="/watchboard" className="text-[13px] text-accent hover:underline">
            ← Watchboard
          </Link>
        }
      />
      <Tabs tabs={FILTERS.map((f) => ({ href: f.key === "all" ? "/watchboard/notepads" : `/watchboard/notepads?show=${f.key}`, label: f.label }))} active={filter === "all" ? "/watchboard/notepads" : `/watchboard/notepads?show=${filter}`} />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <div id="new" className={cn(notePane, "scroll-mt-24 border-dashed p-4")}>
          <p className="mb-2 text-[13px] text-note-muted">New note</p>
          <NoteForm key={sp.saved ?? "new"} action={createNoteAction} people={people} submit="Pin it up" />
        </div>

        {notes.map((n) =>
          sp.edit === n.id && n.authorId === user.id ? (
            <div key={n.id} id={`note-${n.id}`} className={cn(notePane, "scroll-mt-24 p-4")}>
              <div className="mb-2 flex items-baseline justify-between">
                <p className="text-[13px] text-note-muted">Edit note</p>
                <Link href="/watchboard/notepads" scroll={false} className={small}>
                  Cancel
                </Link>
              </div>
              <NoteForm action={updateNoteAction} people={people} note={n} submit="Save" />
            </div>
          ) : (
            <div key={n.id} id={`note-${n.id}`} className={cn("scroll-mt-24 rounded-xl", sp.saved === n.id && "ring-2 ring-note-edge ring-offset-2 ring-offset-canvas")}>
              <NoteCard
                note={n}
                viewerId={user.id}
                actions={
                  n.authorId === user.id || user.role === "ADMIN" ? (
                    <span className="flex shrink-0 gap-3">
                      {n.authorId === user.id ? (
                        <Link href={`?edit=${n.id}#note-${n.id}`} scroll={false} className={small}>
                          Edit
                        </Link>
                      ) : null}
                      <form action={deleteNoteAction}>
                        <input type="hidden" name="noteId" value={n.id} />
                        <button className={small}>Delete</button>
                      </form>
                    </span>
                  ) : null
                }
              />
            </div>
          ),
        )}
      </div>

      {notes.length === 0 ? (
        <p className="mt-6 text-[14px] text-muted">{filter === "mine" ? "You haven't written a note yet." : filter === "shared" ? "No one has shared a note with you yet." : "No notes yet."}</p>
      ) : null}
    </Page>
  );
}
