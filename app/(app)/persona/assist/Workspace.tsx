"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import {
  ASSOCIATE_STARTERS,
  ChatThread,
  Composer,
} from "@/components/assist/ChatThread";
import { AssociateComposer } from "@/components/assist/ObjectPicker";
import { rememberChat, useAssistChat } from "@/components/assist/useAssistChat";
import { cn, inputClass } from "@/components/ui";
import type { ChatMode, ChatSummary, ChatView } from "@/lib/assist-chats";

import { deleteChatAction, pinChatAction, renameChatAction } from "./actions";

const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
});

type Where = { chatHref: (id: string) => string; newHref: string };
const WHERE: Record<ChatMode, Where> = {
  ASSIST: {
    chatHref: (id) => `/persona/assist/c/${id}`,
    newHref: "/persona/assist",
  },
  ASSOCIATE: { chatHref: (id) => `/persona/c/${id}`, newHref: "/persona" },
};

function ChatList({
  chats,
  current,
  where,
}: {
  chats: ChatSummary[];
  current: string | null;
  where: Where;
}) {
  const pinned = chats.filter((c) => c.pinned);
  const recent = chats.filter((c) => !c.pinned);
  const item = (c: ChatSummary) => (
    <li key={c.id}>
      <Link
        href={where.chatHref(c.id)}
        aria-current={c.id === current ? "page" : undefined}
        className={cn(
          "block rounded-lg px-3 py-2 text-[14px] transition",
          c.id === current
            ? "bg-subtle text-ink"
            : "text-muted hover:bg-hover hover:text-ink",
        )}
      >
        <span className="block truncate">{c.title}</span>
        <span className="block text-[11px] text-faint">
          {day.format(new Date(c.updatedAt))}
        </span>
      </Link>
    </li>
  );
  return (
    <nav aria-label="Your chats" className="space-y-4">
      <Link
        href={where.newHref}
        onClick={() => rememberChat(null)}
        className={cn(
          "block rounded-lg border border-line bg-card px-3 py-2 text-center text-[14px] text-ink hover:border-faint",
          !current && "border-faint",
        )}
      >
        New chat
      </Link>
      {pinned.length ? (
        <div>
          <p className="mb-1 px-3 text-[12px] text-faint">Pinned</p>
          <ul>{pinned.map(item)}</ul>
        </div>
      ) : null}
      <div>
        <p className="mb-1 px-3 text-[12px] text-faint">Recent</p>
        {recent.length ? (
          <ul>{recent.map(item)}</ul>
        ) : (
          <p className="px-3 text-[13px] text-faint">
            {pinned.length ? "Nothing else yet." : "Your chats appear here."}
          </p>
        )}
      </div>
      <p className="px-3 text-[11px] leading-relaxed text-faint">
        Only you can see your chats. They&apos;re deleted after 90 days without
        use.
      </p>
    </nav>
  );
}

/** A full-page chat: your saved chats (Assist or Associate) beside the open one. */
export function Workspace({
  chats,
  initial,
  mode = "ASSIST",
}: {
  chats: ChatSummary[];
  initial: ChatView | null;
  mode?: ChatMode;
}) {
  const router = useRouter();
  const where = WHERE[mode];
  const chat = useAssistChat({
    initial,
    mode,
    onCreated: (id) => {
      router.replace(where.chatHref(id), { scroll: false });
      router.refresh();
    },
  });
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rememberChat(initial?.id ?? null);
  }, [initial?.id]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.turns.length, chat.busy]);

  // Title and pin come from the server's copy, which refreshes after a rename or pin.
  const current = chat.chat
    ? {
        ...chat.chat,
        title: initial?.id === chat.chat.id ? initial.title : chat.chat.title,
        pinned:
          initial?.id === chat.chat.id ? initial.pinned : chat.chat.pinned,
      }
    : null;
  return (
    <div className="grid gap-6">
      {/* On laptops the Persona side panel lists the chats (D74). */}
      <aside className="order-2 lg:hidden">
        <ChatList chats={chats} current={current?.id ?? null} where={where} />
      </aside>

      <section
        className="order-1 flex min-h-[60vh] min-w-0 flex-col"
        aria-label={current?.title ?? "New chat"}
      >
        {current ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <h2 className="min-w-0 truncate font-serif text-[22px] text-ink">
              {current.title}
            </h2>
            <div className="flex items-center gap-3 text-[13px]">
              <form action={pinChatAction}>
                <input type="hidden" name="id" value={current.id} />
                <input
                  type="hidden"
                  name="pinned"
                  value={current.pinned ? "no" : "yes"}
                />
                <button className="text-muted hover:text-ink">
                  {current.pinned ? "Unpin" : "Pin"}
                </button>
              </form>
              <details className="relative">
                <summary className="cursor-pointer list-none text-muted marker:hidden hover:text-ink">
                  Rename
                </summary>
                <form
                  action={renameChatAction}
                  className="absolute right-0 z-10 mt-2 flex w-72 gap-2 rounded-xl border border-line bg-card p-3 shadow-lg"
                >
                  <input type="hidden" name="id" value={current.id} />
                  <input
                    name="title"
                    defaultValue={current.title}
                    maxLength={80}
                    className={inputClass}
                    aria-label="Chat name"
                  />
                  <button className="text-accent">Save</button>
                </form>
              </details>
              <form
                action={deleteChatAction}
                onSubmit={(e) => {
                  if (!confirm("Delete this chat? This can't be undone."))
                    e.preventDefault();
                  else rememberChat(null);
                }}
              >
                <input type="hidden" name="id" value={current.id} />
                <button className="text-muted hover:text-bad">Delete</button>
              </form>
            </div>
          </div>
        ) : null}

        <div className="flex-1">
          <ChatThread
            turns={chat.turns}
            busy={chat.busy}
            error={chat.error}
            onDecide={chat.decide}
            onStart={chat.send}
            starters={mode === "ASSOCIATE" ? ASSOCIATE_STARTERS : undefined}
          />
          <div ref={bottom} />
        </div>
        <div className="sticky bottom-0 mt-6 bg-canvas py-3">
          {mode === "ASSOCIATE" ? (
            <AssociateComposer
              onSend={chat.send}
              busy={chat.busy}
              placeholder="Ask Associate, or pick what to work on…"
              compact
            />
          ) : (
            <Composer onSend={chat.send} busy={chat.busy} />
          )}
          <p className="mt-1.5 text-[11px] text-faint">
            Don&apos;t type anyone&apos;s health details: Flowstate holds no
            care records. If anyone is in danger, ring 999.
          </p>
        </div>
      </section>
    </div>
  );
}
