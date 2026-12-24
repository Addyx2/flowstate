"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import { searchAction, type SearchResult } from "@/app/(app)/search/actions";
import { openAssist } from "@/components/assist/AssistPanel";
import { cn } from "@/components/ui";
import { pagesFor, QUICK_ACTIONS } from "@/lib/navigation";

interface Entry {
  key: string;
  group: string;
  label: string;
  hint?: string;
  href: string;
  haystack: string;
}

export const OPEN_PALETTE_EVENT = "flowstate:open-palette";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

const GROUP_LABEL: Record<SearchResult["kind"], string> = {
  Carer: "Carers",
  Package: "Packages",
  "Key person": "Key persons",
};

/** ⌘K / Ctrl K: jump to any page, find a carer or Package, or ask Assist. */
export function CommandPalette({ role }: { role: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState(0);
  const [searching, startSearch] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const staticEntries = useMemo<Entry[]>(() => {
    const actions = QUICK_ACTIONS.filter(
      (a) => !a.adminOnly || role === "ADMIN",
    ).map((a) => ({
      key: `action:${a.label}`,
      group: "Actions",
      label: a.label,
      href: a.href,
      haystack: `${a.label} ${a.keywords}`.toLowerCase(),
    }));
    const pages = pagesFor(role).map((p) => ({
      key: `page:${p.href}`,
      group: "Go to",
      label: p.label === p.section ? p.label : `${p.section} · ${p.label}`,
      href: p.href,
      haystack: `${p.section} ${p.label}`.toLowerCase(),
    }));
    return [...actions, ...pages];
  }, [role]);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const matched = q
      ? staticEntries.filter((e) =>
          q.split(/\s+/).every((word) => e.haystack.includes(word)),
        )
      : staticEntries;
    const records = results.map((r) => ({
      key: `${r.kind}:${r.id}`,
      group: GROUP_LABEL[r.kind],
      label: r.title,
      hint: r.subtitle,
      href: r.href,
      haystack: "",
    }));
    const ask: Entry[] = q
      ? [
          {
            key: "assist",
            group: "Assist",
            label: `Ask Assist: “${query.trim()}”`,
            href: "",
            haystack: "",
          },
        ]
      : [];
    return [...records, ...matched, ...ask];
  }, [query, results, staticEntries]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setSelected(0);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((v) => {
          if (!v)
            returnFocus.current = document.activeElement as HTMLElement | null;
          return !v;
        });
      }
    };
    const onOpen = () => {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  // Focus goes back where it was when the palette closes.
  useEffect(() => {
    if (!open) {
      returnFocus.current?.focus?.();
      returnFocus.current = null;
    }
  }, [open]);

  // Records are searched after a short pause; pages and actions filter instantly.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      startSearch(async () => {
        try {
          const found = await searchAction(q);
          if (current) setResults(found);
        } catch {
          if (current) setResults([]);
        }
      });
    }, 180);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  useEffect(() => setSelected(0), [query, results]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    const asked = query.trim();
    close();
    if (entry.key === "assist") openAssist(asked);
    else router.push(entry.href);
  };

  if (!open) return null;

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-ink/30"
        onClick={close}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and go"
        className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <svg
            viewBox="0 0 24 24"
            className={cn(
              "h-4 w-4 shrink-0 text-faint",
              searching && "animate-pulse",
            )}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelected((i) => Math.min(i + 1, entries.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelected((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(entries[selected]);
              }
            }}
            placeholder="Find a carer or Package, go to a page, or ask Assist"
            className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-faint"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={
              entries[selected] ? `cmd-${selected}` : undefined
            }
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[10px] text-faint sm:block">
            Esc
          </kbd>
        </div>

        <ul
          ref={listRef}
          id="command-list"
          role="listbox"
          className="max-h-[55vh] overflow-y-auto p-2"
        >
          {entries.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-muted">
              {searching ? "Searching…" : `Nothing matches “${query}”`}
            </li>
          ) : (
            entries.map((entry, index) => {
              const header = entry.group !== lastGroup ? entry.group : null;
              lastGroup = entry.group;
              return (
                <li key={entry.key} role="none">
                  {header ? (
                    <p className="px-3 pb-1 pt-2 text-[12px] text-faint">
                      {header}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    id={`cmd-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={index === selected}
                    onMouseMove={() => setSelected(index)}
                    onClick={() => go(entry)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm",
                      index === selected ? "bg-subtle text-ink" : "text-ink/85",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{entry.label}</span>
                      {entry.hint ? (
                        <span className="block truncate text-xs text-muted">
                          {entry.hint}
                        </span>
                      ) : null}
                    </span>
                    {index === selected ? (
                      <span className="text-[11px] text-faint">↵</span>
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="hidden items-center gap-4 border-t border-line bg-canvas px-4 py-2 text-[11px] text-muted sm:flex">
          <span>↑↓ to move</span>
          <span>↵ to open</span>
          <span className="ml-auto">⌘K search · ⌘J Assist</span>
        </div>
      </div>
    </div>
  );
}
