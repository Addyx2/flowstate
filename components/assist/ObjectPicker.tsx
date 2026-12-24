"use client";

import { useEffect, useRef, useState } from "react";

import { searchObjects } from "@/app/(app)/persona/objects";
import { buttonClass, cn } from "@/components/ui";
import {
  OBJECT_KINDS,
  objectsSuffix,
  splitObjects,
  type ObjectKind,
  type ObjectRef,
} from "@/lib/object-kinds";

const KINDS = Object.keys(OBJECT_KINDS) as ObjectKind[];

/**
 * Point Associate at objects, the way you'd add files to a coding agent
 * (D73): one Add button; pick a category, scroll or search, click to attach.
 * What's picked is shown by ObjectChips. Put it in a `relative` box: the
 * list opens to that box's width.
 */
export function ObjectPicker({
  value,
  onChange,
  up = false,
  label = "Add",
}: {
  value: ObjectRef[];
  onChange: (next: ObjectRef[]) => void;
  /** Open the list above the button, for a box at the bottom of the page. */
  up?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState<ObjectKind | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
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

  const close = () => {
    setOpen(null);
    trigger.current?.focus();
  };

  const picked = (o: ObjectRef) =>
    value.some((v) => v.kind === o.kind && v.id === o.id);
  const toggle = (o: ObjectRef) =>
    onChange(
      picked(o)
        ? value.filter((v) => !(v.kind === o.kind && v.id === o.id))
        : [...value, o].slice(-8),
    );

  return (
    <div
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open !== null}
        aria-haspopup="dialog"
        onClick={() => {
          setQ("");
          setOpen(open ? null : KINDS[0]!);
        }}
        className={cn(
          "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition",
          open
            ? "bg-hover text-ink"
            : "text-muted hover:bg-hover hover:text-ink",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        {label}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose what this is about"
          className={cn(
            "absolute inset-x-0 z-30 max-w-[27rem] overflow-hidden rounded-xl border border-line bg-card text-left shadow-xl",
            up ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          <div className="flex flex-wrap gap-1 border-b border-line p-2">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={open === k}
                onClick={() => {
                  setQ("");
                  setOpen(k);
                }}
                className={cn(
                  "rounded-md px-2 py-1 text-[13px] transition",
                  open === k
                    ? "bg-ink text-white"
                    : "text-muted hover:bg-hover hover:text-ink",
                )}
              >
                {OBJECT_KINDS[k].label}
              </button>
            ))}
          </div>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            placeholder={`Search ${OBJECT_KINDS[open].label.toLowerCase()}…`}
            aria-label={`Search ${OBJECT_KINDS[open].label}`}
            className="w-full border-b border-line bg-field px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-faint"
          />
          <ul className="max-h-60 overflow-y-auto py-1">
            {items === null ? (
              <li className="px-3 py-2 text-[13px] text-muted">Loading…</li>
            ) : null}
            {items?.length === 0 ? (
              <li className="px-3 py-2 text-[13px] text-muted">
                {q ? "No matches." : "Nothing here yet."}
              </li>
            ) : null}
            {items?.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  aria-pressed={picked(o)}
                  onClick={() => toggle(o)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[14px] hover:bg-hover"
                >
                  <span
                    aria-hidden="true"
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
                    <span className="shrink-0 text-[12px] text-muted">
                      {o.hint}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** What's been picked, each with a way to take it off. */
export function ObjectChips({
  value,
  onChange,
}: {
  value: ObjectRef[];
  onChange: (next: ObjectRef[]) => void;
}) {
  if (!value.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {value.map((o) => (
        <span
          key={`${o.kind}:${o.id}`}
          className="inline-flex max-w-full items-center gap-1 rounded-md bg-accent-soft py-0.5 pl-2 text-[13px] text-accent"
        >
          <span className="truncate">{o.label}</span>
          <button
            type="button"
            onClick={() => onChange(value.filter((v) => v !== o))}
            aria-label={`Remove ${o.label}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center hover:text-ink"
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

/** Associate's ask box: one box holding the words, what they're about, and Send. */
export function AssociateComposer({
  onSend,
  busy,
  placeholder = "Ask Associate…",
  up = false,
  unsent = null,
  inputRef,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  placeholder?: string;
  /** At the bottom of the page: the Add list opens upwards. */
  up?: boolean;
  /** A message that couldn't be sent, put back so it isn't lost. */
  unsent?: string | null;
  inputRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const [objects, setObjects] = useState<ObjectRef[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    if (!unsent) return;
    const back = splitObjects(unsent);
    setText((now) => now || back.text);
    setObjects((now) => (now.length ? now : back.objects));
  }, [unsent]);
  const ready = Boolean(text.trim()) && !busy;
  return (
    <form
      className="relative rounded-2xl border border-line bg-field shadow-sm transition focus-within:border-faint"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSend(text + objectsSuffix(objects));
        setText("");
        setObjects([]);
      }}
    >
      {objects.length ? (
        <div className="px-3 pt-3">
          <ObjectChips value={objects} onChange={setObjects} />
        </div>
      ) : null}
      <textarea
        ref={inputRef}
        name="message"
        rows={up ? 1 : 2}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Message Associate"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="block max-h-48 w-full resize-none bg-transparent px-4 pb-1 pt-3 text-[15px] leading-relaxed text-ink outline-none [field-sizing:content] placeholder:text-faint"
      />
      <div className="flex items-center justify-between px-2 pb-2">
        <ObjectPicker
          value={objects}
          onChange={setObjects}
          up={up}
          label="Add a shift, carer or Case"
        />
        <button type="submit" disabled={!ready} className={buttonClass}>
          Send
        </button>
      </div>
    </form>
  );
}
