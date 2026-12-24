"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ASSOCIATE_STARTERS, ChatThread, Composer } from "./ChatThread";
import { AssociateComposer } from "./ObjectPicker";
import { currentChatId, useAssistChat } from "./useAssistChat";
import type { ChatMode } from "@/lib/assist-chats";

export const OPEN_ASSIST_EVENT = "flowstate:open-assist";

/** Open the Assist panel from anywhere, optionally asking something straight away. */
export function openAssist(prompt?: string) {
  window.dispatchEvent(
    new CustomEvent(OPEN_ASSIST_EVENT, { detail: { prompt } }),
  );
}

const Spark = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    aria-hidden="true"
  >
    <path
      d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"
      strokeLinejoin="round"
    />
  </svg>
);

/** Assist beside any page: ⌘J / Ctrl J, or the button at the bottom right. */
export function AssistPanel({ firstName }: { firstName: string }) {
  const pathname = usePathname();
  // Full-page chats (Recent Assists, Associate) have their own composer.
  const onAssistPage =
    pathname === "/persona" ||
    pathname.startsWith("/persona/assist") ||
    pathname.startsWith("/persona/c/");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>("ASSIST");
  const chat = useAssistChat({ mode });
  const associate = (chat.chat?.mode ?? mode) === "ASSOCIATE";
  const { send, load } = chat;
  const restored = useRef(false);

  // Carry on the chat this tab was last in (on the page or in the panel).
  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    const id = currentChatId();
    if (id && !chat.chat) void load(id);
  }, [open, load, chat.chat]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [chat.turns, chat.busy, open]);

  useEffect(() => {
    if (open) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      returnFocus.current?.focus?.();
    }
  }, [open]);

  useEffect(() => {
    if (onAssistPage) setOpen(false);
  }, [onAssistPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "j" &&
        !onAssistPage
      ) {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    const onOpen = (e: Event) => {
      if (onAssistPage) return;
      setOpen(true);
      const prompt = (e as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (prompt) setTimeout(() => send(prompt), 0);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_ASSIST_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_ASSIST_EVENT, onOpen);
    };
  }, [open, send, onAssistPage]);

  if (onAssistPage) return null;

  if (!open) {
    // Persona has its own way to ask, so the button would only cover the page (⌘J still works).
    if (pathname.startsWith("/persona")) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed bottom-5 right-5 z-40 inline-flex print:hidden items-center gap-2 rounded-full bg-ink py-2.5 pl-3.5 pr-4 text-sm font-medium text-white shadow-lg transition hover:bg-black ${chat.busy ? "assist-ring" : ""}`}
        aria-label={
          chat.busy ? "Open Assist (working on your request)" : "Open Assist"
        }
      >
        <Spark className={`h-4 w-4 ${chat.busy ? "assist-spark" : ""}`} />
        {chat.busy ? "Working…" : "Assist"}
        <kbd className="ml-1 hidden rounded bg-white/10 px-1.5 text-[10px] text-white/70 sm:inline">
          ⌘J
        </kbd>
      </button>
    );
  }

  return (
    <aside
      className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-card shadow-2xl sm:w-[420px]"
      aria-label="Assist"
      aria-busy={chat.busy}
    >
      <header className="relative flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        {chat.busy ? (
          <span
            className="absolute inset-x-0 -bottom-px h-0.5 overflow-hidden"
            aria-hidden="true"
          >
            <span className="assist-sweep block h-full w-2/5 bg-accent" />
          </span>
        ) : null}
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink text-white">
            <Spark
              className={`h-3.5 w-3.5 ${chat.busy ? "assist-spark" : ""}`}
            />
          </span>
          <div className="min-w-0 leading-tight">
            <div
              role="radiogroup"
              aria-label="Who to ask"
              className="inline-flex rounded-full border border-line bg-subtle p-0.5 text-[12px]"
            >
              {(["ASSIST", "ASSOCIATE"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={(chat.chat?.mode ?? mode) === m}
                  onClick={() => {
                    if ((chat.chat?.mode ?? mode) === m) return;
                    chat.reset();
                    setMode(m);
                  }}
                  className={`rounded-full px-2.5 py-0.5 ${(chat.chat?.mode ?? mode) === m ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink"}`}
                >
                  {m === "ASSIST" ? "Assist" : "Associate"}
                </button>
              ))}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted">
              {chat.chat?.title ??
                (associate
                  ? "Coordinates today's care with you"
                  : "Helps on this page; you confirm every change")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-[12px]">
          {chat.turns.length ? (
            <button
              type="button"
              onClick={chat.reset}
              className="rounded-md px-2 py-1 text-muted hover:bg-hover hover:text-ink"
            >
              New chat
            </button>
          ) : null}
          <Link
            href={
              chat.chat
                ? associate
                  ? `/persona/c/${chat.chat.id}`
                  : `/persona/assist/c/${chat.chat.id}`
                : associate
                  ? "/persona"
                  : "/persona/assist"
            }
            className="rounded-md px-2 py-1 text-muted hover:bg-hover hover:text-ink"
          >
            Full page
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close Assist"
            className="rounded-md px-2 py-1 text-muted hover:bg-hover hover:text-ink"
          >
            ✕
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-5"
        aria-live="polite"
      >
        {chat.turns.length === 0 ? (
          <div className="mb-4">
            <p className="font-serif text-[20px] text-ink">
              {associate
                ? `${firstName}, let's get today's care right.`
                : `Hi ${firstName}, what do you need?`}
            </p>
            <p className="mt-1 text-sm text-muted">
              {associate
                ? "Associate looks across today's visits, cover and checks, puts them in order and proposes a plan. You confirm every change."
                : "Ask about this page or tell Assist what to do. Anything that changes a rota waits for you to confirm."}
            </p>
          </div>
        ) : null}
        <ChatThread
          turns={chat.turns}
          busy={chat.busy}
          error={chat.error}
          onDecide={chat.decide}
          onStart={chat.send}
          starters={associate ? ASSOCIATE_STARTERS : undefined}
          who={associate ? "Associate" : "Assist"}
          compact
        />
      </div>

      <div className="border-t border-line p-3">
        {associate ? (
          <AssociateComposer
            onSend={chat.send}
            busy={chat.busy}
            inputRef={inputRef}
            placeholder="Ask Associate to plan or chase today's care…"
            up
            unsent={chat.unsent}
          />
        ) : (
          <Composer
            onSend={chat.send}
            busy={chat.busy}
            unsent={chat.unsent}
            inputRef={inputRef}
          />
        )}
        <p className="mt-1.5 text-[11px] text-faint">
          If anyone is in danger, ring 999. {associate ? "Associate" : "Assist"}{" "}
          can&apos;t call for help.
        </p>
      </div>
    </aside>
  );
}

/** A button that opens the Assist panel (for server-rendered pages). */
export function AskAssistButton({
  className,
  children = "Ask Assist",
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <button type="button" onClick={() => openAssist()} className={className}>
      {children}
    </button>
  );
}
