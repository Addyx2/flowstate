"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";

import { ASSOCIATE_STARTERS, ChatThread } from "@/components/assist/ChatThread";
import { AssociateComposer } from "@/components/assist/ObjectPicker";
import { useAssistChat } from "@/components/assist/useAssistChat";
import { cn, ghostButtonClass } from "@/components/ui";
import type { CareItem } from "@/lib/care-today";

/** Persona's home (D71): ask Associate, Claude-style, above the day's care. */
export function PersonaHome({
  greeting,
  items,
  children,
  after,
}: {
  greeting: string;
  items: CareItem[];
  children: React.ReactNode;
  after: React.ReactNode;
}) {
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const chat = useAssistChat({
    mode: "ASSOCIATE",
    onCreated: (id) => router.push(`/persona/c/${id}`),
  });
  const ask = (text: string) => {
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    void chat.send(text);
  };

  return (
    <>
      <div ref={top} className="mx-auto max-w-2xl pt-6 text-center">
        <span
          className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-white"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            className={cn("h-5 w-5", chat.busy && "assist-spark")}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
          >
            <path
              d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <h1 className="font-serif text-[34px] leading-tight text-ink">
          {greeting}
        </h1>
        <p className="mt-1 text-[17px] text-muted">How can I help you today?</p>
        <p className="mt-3 text-[12px] uppercase tracking-[0.14em] text-faint">
          Associate · your care partner for quality across every Package
        </p>
      </div>

      <div className="mx-auto mt-6 max-w-2xl">
        {chat.turns.length ? (
          <div className="mb-4 text-left">
            <ChatThread
              turns={chat.turns}
              busy={chat.busy}
              error={chat.error}
              onDecide={chat.decide}
              onStart={ask}
            />
          </div>
        ) : null}
        <AssociateComposer
          onSend={ask}
          busy={chat.busy}
          placeholder="Ask Associate about anything you've picked, or plan today's care…"
          large
        />
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {ASSOCIATE_STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={chat.busy}
              onClick={() => ask(s)}
              className={cn(
                ghostButtonClass,
                "rounded-full py-1.5 text-[13px]",
              )}
            >
              {s}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] text-faint">
          Associate proposes; you confirm every change. No care records. If
          anyone is in danger, ring 999.
        </p>
      </div>

      <section
        aria-label="Care today"
        className="mx-auto mt-12 max-w-3xl rounded-2xl border border-line bg-card p-5 sm:p-6"
      >
        {children}
        {items.length ? (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {items.slice(0, 6).map((i) => (
              <li key={i.key} className="flex items-start gap-3 py-3">
                <span
                  className={cn(
                    "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                    i.tone === "bad" ? "bg-bad" : "bg-warn",
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <Link
                    href={i.href}
                    className="text-[14px] text-ink hover:underline"
                  >
                    {i.title}
                  </Link>
                  <p className="text-[13px] text-muted">{i.detail}</p>
                </div>
                <button
                  type="button"
                  disabled={chat.busy}
                  onClick={() => ask(i.ask)}
                  className="shrink-0 text-[13px] text-accent hover:underline disabled:opacity-50"
                >
                  Ask Associate
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {items.length > 6 ? (
          <Link
            href="/shifts/open"
            className="mt-2 block text-[13px] text-muted hover:text-ink"
          >
            {items.length - 6} more →
          </Link>
        ) : null}
      </section>
      {after}
    </>
  );
}
