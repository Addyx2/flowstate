"use client";

import { useCallback, useRef, useState } from "react";

import { decideProposal, loadChat } from "@/app/(app)/persona/assist/actions";
import type { ChatMode, ChatView } from "@/lib/assist-chats";

export type Turn = ChatView["turns"][number];
export type Proposal = NonNullable<Turn["proposals"]>[number];

/** The chat this browser tab is on, so the panel and the page carry on the same one. */
const CURRENT = "flowstate.assist.current";

export function rememberChat(id: string | null) {
  try {
    if (id) sessionStorage.setItem(CURRENT, id);
    else sessionStorage.removeItem(CURRENT);
  } catch {
    // Storage blocked: the panel starts a new chat next time.
  }
}

export function currentChatId(): string | null {
  try {
    return sessionStorage.getItem(CURRENT);
  } catch {
    return null;
  }
}

/**
 * One saved chat (D33). The server holds the history; this sends only the
 * next message. While Assist works, the question shows straight away.
 */
export function useAssistChat({
  initial = null,
  onCreated,
  mode = "ASSIST",
}: {
  initial?: ChatView | null;
  onCreated?: (id: string) => void;
  mode?: ChatMode;
} = {}) {
  const [chat, setChat] = useState<ChatView | null>(initial);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The last message, if it couldn't be sent: goes back in the box. */
  const [unsent, setUnsent] = useState<string | null>(null);
  const chatRef = useRef<ChatView | null>(initial);
  const busy = pending !== null;

  const set = useCallback((next: ChatView | null) => {
    chatRef.current = next;
    setChat(next);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || chatRef.current === undefined || pending !== null) return;
      const wasNew = !chatRef.current;
      setPending(message);
      setUnsent(null);
      setError(null);
      try {
        const res = await fetch("/api/assist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: chatRef.current?.id ?? null,
            message,
            mode: chatRef.current?.mode ?? mode,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Assist couldn't answer");
        set(json.chat as ChatView);
        rememberChat(json.chat.id);
        if (wasNew) onCreated?.(json.chat.id);
      } catch (e) {
        setUnsent(message);
        setError(e instanceof Error ? e.message : "Assist couldn't answer");
      } finally {
        setPending(null);
      }
    },
    [pending, set, onCreated, mode],
  );

  const decide = useCallback(
    async (id: string, approve: boolean) => {
      const result = await decideProposal(id, approve);
      const current = chatRef.current;
      if (!current) return;
      set({
        ...current,
        turns: current.turns.map((t) => ({
          ...t,
          proposals: t.proposals?.map((p) =>
            p.id !== id
              ? p
              : {
                  ...p,
                  state: !approve ? "declined" : result.ok ? "done" : "failed",
                  note: result.message,
                },
          ),
        })),
      });
    },
    [set],
  );

  /** Opens a saved chat (for the panel). Returns false if it's gone. */
  const load = useCallback(
    async (id: string) => {
      const view = await loadChat(id).catch(() => null);
      if (!view) {
        rememberChat(null);
        return false;
      }
      set(view);
      return true;
    },
    [set],
  );

  const reset = useCallback(() => {
    setError(null);
    setUnsent(null);
    set(null);
    rememberChat(null);
  }, [set]);

  // The question shows at once while Assist works on it.
  const turns: Turn[] = pending
    ? [...(chat?.turns ?? []), { role: "user", text: pending }]
    : (chat?.turns ?? []);

  return { chat, turns, busy, error, unsent, send, decide, load, reset };
}
