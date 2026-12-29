"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ASSOCIATE_STARTERS, ChatThread } from "@/components/assist/ChatThread";
import { AssociateComposer } from "@/components/assist/ObjectPicker";
import { useAssistChat } from "@/components/assist/useAssistChat";
import { chipClass, cn, ghostButtonClass, linkClass } from "@/components/ui";
import type { Improvement } from "@/lib/look-ahead";
import type { CareItem } from "@/lib/care-today";

const SHOWN = 5;

/** Persona's home: the ask box, then what needs you today. Asking turns it into the chat. */
export function PersonaHome({
  greeting,
  items,
  summary,
  open,
  ahead,
}: {
  greeting: string;
  items: CareItem[];
  summary: string;
  /** Shifts with nobody booked in the next 48 hours. */
  open: number;
  /** What could be better, from the Efficiency library (D98). */
  ahead: Improvement[];
}) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const chat = useAssistChat({
    mode: "ASSOCIATE",
    onCreated: (id) => router.push(`/persona/c/${id}`),
  });
  const ask = (text: string) => {
    window.scrollTo({ top: 0 });
    void chat.send(text);
  };

  if (chat.turns.length)
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <ChatThread
          chat={chat}
          onStart={ask}
          who="Associate"
        />
      </div>
    );

  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 sm:px-6 pt-8 lg:pt-16">
      <h1 className="font-serif text-title1 text-ink">
        {greeting}
      </h1>
      <p className="mb-6 mt-1 text-callout text-muted">
        How can I help you today?
      </p>

      <AssociateComposer onSend={ask} busy={chat.busy} unsent={chat.unsent} />
      {chat.error ? (
        <p role="alert" className="mt-2 text-body text-bad">
          {chat.error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/persona/cover"
          className={cn(chipClass(false), "border-ink text-ink")}
        >
          A carer can&apos;t work
        </Link>
        {ASSOCIATE_STARTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => ask(s)}
            className={chipClass(false)}
          >
            {s}
          </button>
        ))}
      </div>

      <section aria-labelledby="needs-you" className="mt-12">
        <h2 id="needs-you" className="font-serif text-title3 text-ink">
          {items.length ? "Needs you today" : "Nothing needs you right now"}
        </h2>
        <p className="mb-3 mt-1 text-body text-muted">
          {summary}
          {open ? (
            <>
              {" · "}
              <Link
                href="/persona/cover?open=1"
                className={linkClass}
              >
                Plan cover
              </Link>
            </>
          ) : null}
        </p>
        {items.length ? (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {shown.map((i) => (
              <li
                key={i.key}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6"
              >
                <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                  <Link
                    href={i.href}
                    className="tap text-callout font-medium text-ink hover:underline"
                  >
                    {i.title}
                  </Link>
                  <p className="text-body text-muted">
                    {i.tone === "bad" ? (
                      <span className="font-medium text-bad">Urgent · </span>
                    ) : null}
                    {i.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => ask(i.ask)}
                  aria-label={`${i.action}: ${i.title}`}
                  className={cn(ghostButtonClass, "shrink-0 text-body")}
                >
                  {i.action}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {items.length > SHOWN ? (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll(!all)}
            className="mt-2 px-1 py-2 text-body text-accent hover:underline"
          >
            {all ? "Show fewer" : `Show ${items.length - SHOWN} more`}
          </button>
        ) : null}
      </section>

      {ahead.length ? (
        <section aria-labelledby="ahead" className="mt-8">
          <h2 id="ahead" className="font-serif text-title3">
            Worth improving
          </h2>
          <p className="mb-3 mt-1 text-body text-muted">
            What Persona noticed about the week ahead.
          </p>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {ahead.map((i) => (
              <li
                key={i.key}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6"
              >
                <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                  <Link
                    href={i.href}
                    className="tap text-callout font-medium text-ink hover:underline"
                  >
                    {i.title}
                  </Link>
                  <p className="text-body text-muted">{i.why}</p>
                </div>
                <button
                  type="button"
                  onClick={() => ask(i.ask)}
                  aria-label={`Work on it: ${i.title}`}
                  className={cn(ghostButtonClass, "shrink-0 text-body")}
                >
                  Work on it
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="mt-8 text-caption text-muted">
        Associate proposes; you confirm every change. It holds no care records.
        If anyone is in danger, ring 999.{" "}
        <Link href="/persona/behaviour" className={linkClass}>
          How Persona behaves
        </Link>
      </p>
    </div>
  );
}
