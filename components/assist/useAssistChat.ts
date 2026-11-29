"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { decideProposal } from "@/app/(app)/persona/assist/actions";

export interface Proposal {
  id: string;
  summary: string;
  state: "pending" | "done" | "declined" | "failed";
  note?: string;
}

export interface Turn {
  role: "user" | "assistant";
  text: string;
  proposals?: Proposal[];
}

// The conversation lives in this browser tab only (not saved on the server),
// so the Assist page and the panel carry on the same chat.
const KEY = "flowstate.assist.chat";
const CHANGED = "flowstate:assist-chat";
// An odd number: the history sent always starts and ends with a question (MAX_HISTORY is 40).

function read(): Turn[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(turns: Turn[]) {
  try {
    if (turns.length) sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-40)));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the chat lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function useAssistChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnsRef = useRef<Turn[]>([]);

  const update = useCallback((next: Turn[]) => {
    turnsRef.current = next;
    setTurns(next);
    write(next);
  }, []);

  useEffect(() => {
    const sync = () => {
      const stored = read();
      turnsRef.current = stored;
      setTurns(stored);
    };
    sync();
    window.addEventListener(CHANGED, sync);
    return () => window.removeEventListener(CHANGED, sync);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || busy) return;
      const next: Turn[] = [...turnsRef.current, { role: "user", text: clean }];
      update(next);
      setBusy(true);
      setError(null);
      try {
        const res = await fetch("/api/assist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ history: next.slice(-39).map((t) => ({ role: t.role, text: t.text.slice(0, 4000) })) }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Assist couldn't answer");
        update([
          ...next,
          { role: "assistant", text: json.text, proposals: (json.proposals ?? []).map((p: { id: string; summary: string }) => ({ ...p, state: "pending" })) },
        ]);
      } catch (e) {
        // Drop the unanswered question so the history stays user/assistant pairs.
        update(next.slice(0, -1));
        setError(e instanceof Error ? e.message : "Assist couldn't answer");
      } finally {
        setBusy(false);
      }
    },
    [busy, update],
  );

  const decide = useCallback(
    async (id: string, approve: boolean) => {
      const result = await decideProposal(id, approve);
      update(
        turnsRef.current.map((t) => ({
          ...t,
          proposals: t.proposals?.map((p) => (p.id !== id ? p : { ...p, state: !approve ? "declined" : result.ok ? "done" : "failed", note: result.message })),
        })),
      );
    },
    [update],
  );

  const reset = useCallback(() => {
    setError(null);
    update([]);
  }, [update]);

  return { turns, busy, error, send, decide, reset };
}
