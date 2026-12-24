// Notepads (D61): the yellow note panes, the note form, and the Watchboard slider.
import Link from "next/link";

import { ActionForm, type FormState } from "@/components/ActionForm";
import { cn } from "@/components/ui";
import { ago } from "@/lib/format";
import { NOTE_LIMITS, sharedWith, type NoteWithPeople } from "@/lib/notes";

import { SliderArrows } from "./SliderArrows";

export const notePane =
  "rounded-xl border border-note-edge bg-note text-note-ink shadow-[0_1px_0_var(--color-note-edge),0_8px_20px_-12px_rgba(90,70,0,0.35)]";
const noteInput =
  "w-full rounded-lg border border-note-edge/80 bg-white/55 px-3 py-2 text-[14px] text-note-ink placeholder:text-note-muted/70 focus:border-note-muted focus:outline-none";

function when(d: Date) {
  const day = ago(d);
  return day === "today"
    ? d.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/London",
      })
    : day;
}

export function NoteCard({
  note,
  viewerId,
  compact = false,
  actions,
}: {
  note: NoteWithPeople;
  viewerId: string;
  compact?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <article
      className={cn(
        notePane,
        "flex flex-col p-4",
        compact ? "h-48 w-64 shrink-0 snap-start" : "h-full min-h-48",
      )}
    >
      {note.title ? (
        <h3 className="mb-1.5 font-serif text-[19px] leading-snug">
          {note.title}
        </h3>
      ) : null}
      <p
        className={cn(
          "whitespace-pre-wrap text-[14px] leading-relaxed",
          compact && (note.title ? "line-clamp-3" : "line-clamp-5"),
        )}
      >
        {note.body}
      </p>
      <footer className="mt-auto flex items-end justify-between gap-2 pt-3 text-[12px] text-note-muted">
        <span>
          {note.authorId === viewerId ? "You" : note.author.name} ·{" "}
          {when(note.updatedAt)}
          <span className="block">{sharedWith(note, viewerId)}</span>
        </span>
        {actions}
      </footer>
    </article>
  );
}

type Person = { id: string; name: string };

export function NoteForm({
  action,
  people,
  note,
  submit,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  people: Person[];
  note?: NoteWithPeople;
  submit: string;
}) {
  const share = note
    ? note.everyone
      ? "everyone"
      : note.shares.length
        ? "people"
        : "me"
    : "everyone";
  const chosen = new Set(note?.shares.map((s) => s.userId));
  return (
    <ActionForm action={action} submit={submit} className="group">
      {note ? <input type="hidden" name="noteId" value={note.id} /> : null}
      <input
        name="title"
        maxLength={NOTE_LIMITS.title}
        defaultValue={note?.title ?? ""}
        placeholder="Title (optional)"
        className={cn(noteInput, "font-serif text-[17px]")}
      />
      <textarea
        name="body"
        required
        rows={4}
        maxLength={NOTE_LIMITS.body}
        defaultValue={note?.body}
        placeholder="Write a note for the office…"
        className={noteInput}
      />
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        <legend className="mb-1 text-[12px] text-note-muted">Share with</legend>
        {(
          [
            ["everyone", "Everyone in the office"],
            ["people", "Choose people"],
            ["me", "Only me"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-1.5">
            <input
              type="radio"
              name="share"
              value={value}
              defaultChecked={share === value}
              className="accent-note-ink"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="hidden flex-wrap gap-x-4 gap-y-1 rounded-lg bg-white/40 p-2 text-[13px] group-has-[input[value=people]:checked]:flex">
        {people.length === 0 ? (
          <span className="text-note-muted">
            No one else in the office yet.
          </span>
        ) : null}
        {people.map((p) => (
          <label key={p.id} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              name="with"
              value={p.id}
              defaultChecked={chosen.has(p.id)}
              className="accent-note-ink"
            />
            {p.name}
          </label>
        ))}
      </div>
      <p className="text-[11px] text-note-muted">
        Office notes only: nothing about the health or care of the people you
        support.
      </p>
    </ActionForm>
  );
}

/** Recent notes on the Watchboard, side by side; scroll or use the arrows. */
export function NoteSlider({
  notes,
  viewerId,
}: {
  notes: NoteWithPeople[];
  viewerId: string;
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-medium">Notepads</h2>
        <div className="flex items-center gap-4">
          {notes.length > 2 ? <SliderArrows target="note-slider" /> : null}
          <Link
            href="/watchboard/notepads"
            className="text-[13px] text-accent hover:underline"
          >
            Open all notes
          </Link>
        </div>
      </div>
      <div
        id="note-slider"
        className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-1 pb-3 [scrollbar-width:thin]"
      >
        {notes.map((n) => (
          <Link
            key={n.id}
            href={`/watchboard/notepads#note-${n.id}`}
            className="block shrink-0 transition hover:-translate-y-0.5"
          >
            <NoteCard note={n} viewerId={viewerId} compact />
          </Link>
        ))}
        <Link
          href="/watchboard/notepads#new"
          className="flex h-48 w-64 shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-note-edge bg-note/40 text-[14px] text-note-muted transition hover:bg-note/70"
        >
          <span className="text-[26px] leading-none">+</span>
          {notes.length ? "New note" : "Write the first note for the office"}
        </Link>
      </div>
    </section>
  );
}
