"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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

const chatHref = (mode: ChatMode, id: string) =>
  mode === "ASSOCIATE" ? `/persona/c/${id}` : `/persona/assist/c/${id}`;

/** Every saved Assist chat, pinned first. */
function ChatList({ chats }: { chats: ChatSummary[] }) {
  if (!chats.length)
    return (
      <p className="mt-8 text-[14px] text-muted">
        No chats yet. Ask here, or press ⌘J on any page.
      </p>
    );
  return (
    <section aria-labelledby="assist-chats" className="mt-10">
      <h2 id="assist-chats" className="mb-2 text-[15px] font-medium text-ink">
        Your chats
      </h2>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {[...chats]
          .sort((a, b) => Number(b.pinned) - Number(a.pinned))
          .map((c) => (
            <li key={c.id}>
              <Link
                href={chatHref("ASSIST", c.id)}
                className="flex items-baseline justify-between gap-4 px-5 py-3 hover:bg-hover"
              >
                <span className="truncate text-[15px] text-ink">{c.title}</span>
                <span className="shrink-0 text-[13px] text-muted">
                  {c.pinned ? "Pinned · " : ""}
                  {day.format(new Date(c.updatedAt))}
                </span>
              </Link>
            </li>
          ))}
      </ul>
      <p className="mt-2 text-[13px] text-muted">
        Only you can see these. They&apos;re deleted after 90 days without use.
      </p>
    </section>
  );
}

/** A full-page chat with Assist or Associate. With no chat open, your Assist chats are listed below the box. */
export function Workspace({
  chats = [],
  initial,
  mode = "ASSIST",
}: {
  chats?: ChatSummary[];
  initial: ChatView | null;
  mode?: ChatMode;
}) {
  const router = useRouter();
  const chat = useAssistChat({
    initial,
    mode,
    onCreated: (id) => {
      router.replace(chatHref(mode, id), { scroll: false });
      router.refresh();
    },
  });
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rememberChat(initial?.id ?? null);
  }, [initial?.id]);

  useEffect(() => {
    if (!chat.turns.length) return;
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
  const who = mode === "ASSOCIATE" ? "Associate" : "Assist";
  const ask = (
    <>
      {mode === "ASSOCIATE" ? (
        <AssociateComposer
          onSend={chat.send}
          busy={chat.busy}
          unsent={chat.unsent}
          up
        />
      ) : (
        <Composer onSend={chat.send} busy={chat.busy} unsent={chat.unsent} />
      )}
      <p className="mt-1.5 text-[12px] text-muted">
        Don&apos;t type anyone&apos;s health details. If anyone is in danger,
        ring 999.
      </p>
    </>
  );
  const thread = (
    <ChatThread
      turns={chat.turns}
      busy={chat.busy}
      error={chat.error}
      onDecide={chat.decide}
      onStart={chat.send}
      starters={mode === "ASSOCIATE" ? ASSOCIATE_STARTERS : undefined}
      who={who}
    />
  );

  if (!current && !chat.turns.length)
    return (
      <div className="max-w-3xl">
        {ask}
        <div className="mt-4">{thread}</div>
        <ChatList chats={chats} />
      </div>
    );

  return (
    <section
      className="mx-auto flex min-h-[calc(100dvh-7.5rem)] w-full max-w-3xl flex-col px-5 lg:min-h-dvh"
      aria-label={current?.title ?? "New chat"}
    >
      {current ? (
        <header className="sticky top-16 z-20 flex items-center justify-between gap-3 bg-canvas py-4 lg:top-0">
          <h1 className="min-w-0 truncate text-[16px] font-medium text-ink">
            {current.title}
          </h1>
          <ChatMenu key={`${current.title}-${current.pinned}`} chat={current} />
        </header>
      ) : null}
      <div className="flex-1 pt-4">
        {thread}
        <div ref={bottom} className="h-6" />
      </div>
      <div className="sticky bottom-0 bg-canvas pb-4 pt-1">{ask}</div>
    </section>
  );
}

/** Pin, rename and delete, out of the way until wanted. */
function ChatMenu({
  chat,
}: {
  chat: { id: string; title: string; pinned: boolean };
}) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const item =
    "block w-full rounded-md px-3 py-2 text-left text-[14px] text-ink hover:bg-hover";
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-label="Chat options"
        aria-expanded={open}
        onClick={() => {
          setRenaming(false);
          setOpen(!open);
        }}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      {open ? (
        <div className="absolute right-0 top-full mt-1 w-64 rounded-xl border border-line bg-card p-1 shadow-xl">
          {renaming ? (
            <form
              key="rename"
              action={renameChatAction}
              className="flex gap-2 p-2"
            >
              <input type="hidden" name="id" value={chat.id} />
              <input
                name="title"
                autoFocus
                defaultValue={chat.title}
                maxLength={80}
                className={inputClass}
                aria-label="Chat name"
              />
              <button className="text-[14px] text-accent">Save</button>
            </form>
          ) : (
            <div key="menu">
              <form key="pin" action={pinChatAction}>
                <input type="hidden" name="id" value={chat.id} />
                <input
                  type="hidden"
                  name="pinned"
                  value={chat.pinned ? "no" : "yes"}
                />
                <button className={item}>
                  {chat.pinned ? "Unpin" : "Pin"}
                </button>
              </form>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className={item}
              >
                Rename
              </button>
              <form
                action={deleteChatAction}
                onSubmit={(e) => {
                  if (!confirm("Delete this chat? This can't be undone."))
                    e.preventDefault();
                  else rememberChat(null);
                }}
              >
                <input type="hidden" name="id" value={chat.id} />
                <button className={cn(item, "text-bad")}>Delete</button>
              </form>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
