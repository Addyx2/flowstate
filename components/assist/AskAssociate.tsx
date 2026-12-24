"use client";

import { useRouter } from "next/navigation";

import { cn } from "@/components/ui";

import { useAssistChat } from "./useAssistChat";

/** Starts an Associate chat about something (a Case) and opens it full-page (D72). */
export function AskAssociate({
  prompts,
  context,
}: {
  prompts: string[];
  context: string;
}) {
  const router = useRouter();
  const chat = useAssistChat({
    mode: "ASSOCIATE",
    onCreated: (id) => router.push(`/persona/c/${id}`),
  });
  return (
    <div className="space-y-2">
      {prompts.map((p) => (
        <button
          key={p}
          type="button"
          disabled={chat.busy}
          onClick={() => void chat.send(`${p}\n\n(${context})`)}
          className={cn(
            "block w-full rounded-lg border border-line bg-card px-3 py-2 text-left text-[13px] text-ink transition hover:border-faint disabled:opacity-50",
          )}
        >
          {p}
        </button>
      ))}
      {chat.busy ? (
        <p className="text-[12px] text-muted">Associate is reading the case…</p>
      ) : null}
      {chat.error ? <p className="text-[12px] text-bad">{chat.error}</p> : null}
    </div>
  );
}
