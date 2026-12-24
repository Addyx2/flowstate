"use client";

import { useEffect, useRef, useState } from "react";

import { searchObjects } from "@/app/(app)/persona/objects";
import { cn } from "@/components/ui";
import {
  OBJECT_KINDS,
  objectsSuffix,
  type ObjectKind,
  type ObjectRef,
} from "@/lib/object-kinds";

import { Composer } from "./ChatThread";

const KINDS = Object.keys(OBJECT_KINDS) as ObjectKind[];

/**
 * Point Associate at objects, the way you'd add files to a coding agent
 * (D73): pick a category, scroll or search, click to attach.
 */
export function ObjectPicker({
  value,
  onChange,
  compact = false,
}: {
  value: ObjectRef[];
  onChange: (next: ObjectRef[]) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState<ObjectKind | null>(null);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ObjectRef[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setItems(null);
    const t = setTimeout(() => {
      searchObjects(open, q)
        .then((r) => live && setItems(r))
        .catch(() => live && setItems([]));
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, q]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  const picked = (o: ObjectRef) =>
    value.some((v) => v.kind === o.kind && v.id === o.id);
  const toggle = (o: ObjectRef) =>
    onChange(
      picked(o)
        ? value.filter((v) => !(v.kind === o.kind && v.id === o.id))
        : [...value, o].slice(-8),
    );

  return (
    <div ref={box} className="relative">
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]"
        role="toolbar"
        aria-label="Add objects for Associate to work on"
      >
        <span className="shrink-0 pr-1 text-[12px] text-faint">Work on</span>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-expanded={open === k}
            onClick={() => {
              setQ("");
              setOpen(open === k ? null : k);
            }}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-[12px] transition",
              open === k
                ? "border-ink bg-ink text-white"
                : "border-line bg-card text-muted hover:border-faint hover:text-ink",
            )}
          >
            {OBJECT_KINDS[k].label}
          </button>
        ))}
      </div>

      {open ? (
        <div
          className={cn(
            "absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-line bg-card text-left shadow-xl",
            compact ? "bottom-full mb-2" : "",
          )}
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${OBJECT_KINDS[open].label.toLowerCase()}…`}
            aria-label={`Search ${OBJECT_KINDS[open].label}`}
            className="w-full border-b border-line bg-field px-3 py-2 text-[13px] outline-none"
          />
          <ul
            className="max-h-60 overflow-y-auto py-1"
            role="listbox"
            aria-multiselectable="true"
          >
            {items === null ? (
              <li className="px-3 py-2 text-[13px] text-faint">Loading…</li>
            ) : null}
            {items?.length === 0 ? (
              <li className="px-3 py-2 text-[13px] text-faint">
                Nothing here.
              </li>
            ) : null}
            {items?.map((o) => (
              <li key={o.id} role="option" aria-selected={picked(o)}>
                <button
                  type="button"
                  onClick={() => toggle(o)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-hover"
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]",
                      picked(o)
                        ? "border-ink bg-ink text-white"
                        : "border-line",
                    )}
                  >
                    {picked(o) ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {o.label}
                  </span>
                  {o.hint ? (
                    <span className="shrink-0 text-[11px] text-faint">
                      {o.hint}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {value.length ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {value.map((o) => (
            <span
              key={`${o.kind}:${o.id}`}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-accent-soft px-2 py-0.5 text-[12px] text-accent"
            >
              <span className="text-accent/70">{OBJECT_KINDS[o.kind].one}</span>
              <span className="truncate">{o.label}</span>
              <button
                type="button"
                onClick={() => toggle(o)}
                aria-label={`Remove ${o.label}`}
                className="ml-0.5 text-accent/70 hover:text-accent"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Associate's ask box: the picker above the composer; picked objects travel with the message. */
export function AssociateComposer({
  onSend,
  busy,
  placeholder,
  large = false,
  compact = false,
  inputRef,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  placeholder?: string;
  large?: boolean;
  compact?: boolean;
  inputRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const [objects, setObjects] = useState<ObjectRef[]>([]);
  return (
    <div className="space-y-2">
      <ObjectPicker value={objects} onChange={setObjects} compact={compact} />
      <Composer
        onSend={(text) => {
          onSend(text + objectsSuffix(objects));
          setObjects([]);
        }}
        busy={busy}
        placeholder={placeholder}
        large={large}
        inputRef={inputRef}
      />
    </div>
  );
}
