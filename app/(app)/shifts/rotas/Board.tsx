"use client";

import { useRef, useState, useTransition } from "react";

import type { FormState } from "@/components/ActionForm";
import { buttonClass, ghostButtonClass } from "@/components/ui";
import { dropTimes } from "@/lib/calendar";

import { dropShiftAction } from "../actions";
import { offerTexts } from "../Texts";

interface Held {
  id: string;
  label: string;
  who: string;
  date: string;
  start: string;
  end: string;
  cell: HTMLElement;
  /** Where in the timeline it was picked up, in pixels. */
  x: number;
}

interface Move {
  input: { shiftId: string; date: string; start: string; end: string; carerId?: string };
  label: string;
  to: string;
}

const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Lets the calendar inside it be rearranged by dragging. Blocks and cells say
 * what they are in data attributes, so they stay server-rendered. A drop asks
 * first, then runs the same action as the side panel and Assist. On a touch
 * screen, or from the keyboard, the side panel makes the same changes.
 */
export function Board({ by, children }: { by: "carer" | "package"; children: React.ReactNode }) {
  const held = useRef<Held | null>(null);
  const over = useRef<HTMLElement | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  const [hint, setHint] = useState<{ x: number; y: number; text: string } | null>(null);
  const [pending, start] = useTransition();

  const mark = (cell: HTMLElement | null) => {
    if (over.current === cell) return;
    over.current?.removeAttribute("data-over");
    cell?.setAttribute("data-over", "");
    over.current = cell;
  };
  const drop = () => {
    mark(null);
    setHint(null);
    held.current = null;
  };

  /** What letting go here would do. Null when that's nothing, or isn't allowed. */
  function plan(e: React.DragEvent): { cell: HTMLElement; move: Move } | null {
    const h = held.current;
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-row]");
    if (!h || !cell) return null;
    const { row, rowName, day, hour } = cell.dataset as Record<string, string | undefined>;
    const newRow = row !== h.cell.dataset.row;
    // A Package's shift can't become another Package's.
    if (by === "package" && newRow) return null;
    const times = dropTimes(h, { day: day!, fromDay: h.cell.dataset.day!, moved: hour ? (e.clientX - cell.getBoundingClientRect().left - h.x) / Number(hour) : 0, newRow });
    if (!newRow && !times.changed) return null;
    const { date, start, end } = times;
    return {
      cell,
      move: {
        input: { shiftId: h.id, date, start, end, carerId: newRow ? row : undefined },
        label: h.label,
        to: [times.changed ? `${dayName(date)} ${start}–${end}` : null, newRow ? (row === "open" ? "open, with nobody booked" : `${times.changed ? "with " : ""}${rowName}`) : h.who ? `still with ${h.who}` : null].filter(Boolean).join(", "),
      },
    };
  }

  function confirm() {
    if (!move) return;
    start(async () => {
      const r = await dropShiftAction(move.input).catch((): FormState => ({ error: "That didn't go through. Check your connection and try again." }));
      setMove(null);
      if (!r.error && offerTexts(r)) return;
      setSaid(r.error ? { text: r.error, bad: true } : { text: r.ok ?? "Moved." });
    });
  }

  return (
    <div
      onDragStart={(e) => {
        const block = (e.target as HTMLElement).closest<HTMLElement>("[data-shift]");
        const cell = block?.closest<HTMLElement>("[data-row]");
        if (!block || !cell || pending) return e.preventDefault();
        const d = block.dataset;
        held.current = { id: d.shift!, label: d.label!, who: d.who!, date: d.date!, start: d.start!, end: d.end!, cell, x: e.clientX - cell.getBoundingClientRect().left };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", d.label!);
        setMove(null);
        setSaid(null);
      }}
      onDragOver={(e) => {
        const p = plan(e);
        mark(p?.cell ?? null);
        setHint(p ? { x: e.clientX, y: e.clientY, text: p.move.to } : null);
        if (!p) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onDrop={(e) => {
        const p = plan(e);
        e.preventDefault();
        if (p) setMove(p.move);
        drop();
      }}
      onDragEnd={drop}
    >
      {children}
      {hint ? (
        <span className="pointer-events-none fixed z-50 rounded-md bg-ink px-2 py-1 text-[12px] text-white shadow-lg" style={{ left: hint.x + 14, top: hint.y + 16 }}>
          {hint.text}
        </span>
      ) : null}
      {move || said ? (
        <div role="status" className="fixed inset-x-4 bottom-5 z-[46] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 shadow-2xl">
          {move ? (
            <>
              <p className="min-w-0 flex-1 text-[14px]">
                Move <span className="font-medium">{move.label}</span> to <span className="font-medium">{move.to}</span>?
              </p>
              <span className="flex gap-2">
                <button type="button" onClick={() => setMove(null)} disabled={pending} className={ghostButtonClass}>
                  Leave it
                </button>
                <button type="button" autoFocus onClick={confirm} disabled={pending} className={buttonClass}>
                  {pending ? "Moving…" : "Move"}
                </button>
              </span>
            </>
          ) : (
            <>
              <p className={`min-w-0 flex-1 text-[14px] ${said!.bad ? "text-bad" : ""}`}>{said!.bad ? `Not moved. ${said!.text}` : said!.text}</p>
              <button type="button" onClick={() => setSaid(null)} className={ghostButtonClass}>
                OK
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
