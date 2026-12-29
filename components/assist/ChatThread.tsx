"use client";

import { useEffect, useState } from "react";

import { buttonClass, cn, ghostButtonClass } from "@/components/ui";

import { hideObjectIds } from "@/lib/object-kinds";

import { reportAnswer } from "@/app/(app)/persona/assist/actions";

import type { Turn, useAssistChat } from "./useAssistChat";

export const STARTERS = [
  "What needs me today?",
  "Fill the open shifts for this weekend",
  "Who has low rapport, and why?",
  "Any requests waiting?",
];
/** Associate starts from the day's care, not a page. */
export const ASSOCIATE_STARTERS = [
  "Plan today's care with me",
  "Is tomorrow fully covered?",
  "Who's at risk of a late visit?",
];

/** The conversation, with proposed changes to confirm or decline. Used by the Assist page and panel. */
export function ChatThread({
  chat,
  onStart,
  starters = STARTERS,
  compact = false,
  who = "Assist",
}: {
  chat: ReturnType<typeof useAssistChat>;
  onStart: (text: string) => void;
  starters?: string[];
  compact?: boolean;
  /** Who is answering, named while it works. */
  who?: "Assist" | "Associate";
}) {
  const { turns, busy, error, decide: onDecide } = chat;
  const last = turns.at(-1);
  return (
    <div className="space-y-4">
      {turns.length === 0 ? (
        <div className={cn("flex gap-2", compact ? "flex-col" : "flex-wrap")}>
          {starters.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onStart(s)}
              className={cn(ghostButtonClass, compact && "text-left")}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {turns.map((t, i) => (
        <div
          key={i}
          className={cn(
            "assist-in",
            t.role === "user"
              ? "ml-auto max-w-[85%] rounded-2xl rounded-br-md border border-line bg-subtle px-4 py-2.5"
              : "max-w-[95%] px-1",
          )}
        >
          <p
            className={cn(
              "whitespace-pre-wrap leading-relaxed",
              compact ? "text-sm" : "text-[15px]",
            )}
          >
            {hideObjectIds(t.text)}
          </p>
          {t.proposals?.map((p) => (
            <div
              key={p.id}
              className="mt-3 rounded-xl border border-accent/30 bg-accent-soft p-3"
            >
              <p className="text-[12px] font-medium text-accent">
                Proposed change
              </p>
              <p className="my-1 whitespace-pre-line text-sm">{p.summary}</p>
              {p.state === "pending" ? (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => onDecide(p.id, true)}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className={ghostButtonClass}
                    onClick={() => onDecide(p.id, false)}
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <p
                  className={cn(
                    "text-xs",
                    p.state === "done"
                      ? "text-ok"
                      : p.state === "failed"
                        ? "text-bad"
                        : "text-muted",
                  )}
                >
                  {p.note}
                  {p.undoId ? (
                    <button
                      type="button"
                      onClick={() => chat.undo(p.id, p.undoId!)}
                      className="ml-2 text-accent underline-offset-2 hover:underline"
                    >
                      Undo
                    </button>
                  ) : null}
                </p>
              )}
            </div>
          ))}
        </div>
      ))}
      {!busy && chat.chat && last?.role === "assistant" ? (
        <AfterAnswer
          key={`${chat.chat.id}-${turns.length}`}
          chatId={chat.chat.id}
          onAgain={
            last.proposals?.some((p) => p.state === "done")
              ? undefined
              : chat.again
          }
        />
      ) : null}
      {busy ? (
        <div className="flex items-center gap-3">
          <Working who={who} />
          <button
            type="button"
            onClick={chat.stop}
            className={cn(ghostButtonClass, "py-1 text-[13px]")}
          >
            Stop
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const WHY_WRONG = [
  "The facts were wrong",
  "It missed the point",
  "Not how we'd do it",
  "The way it was said",
];

/** Under the latest answer: ask for another, or say it was wrong. */
function AfterAnswer({
  chatId,
  onAgain,
}: {
  chatId: string;
  onAgain?: () => void;
}) {
  const [step, setStep] = useState<"idle" | "why" | "sent" | "failed">("idle");
  const link = "text-[13px] text-muted hover:text-ink";
  if (step === "why")
    return (
      <div className="space-y-2 px-1">
        <p className="text-[13px] text-muted">
          What was wrong? Your admin will see this question and answer.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {WHY_WRONG.map((w) => (
            <button
              key={w}
              type="button"
              className="rounded-full border border-line bg-card px-3 py-1 text-[13px] hover:border-faint"
              onClick={async () =>
                setStep(
                  (await reportAnswer(chatId, w).catch(() => false))
                    ? "sent"
                    : "failed",
                )
              }
            >
              {w}
            </button>
          ))}
          <button type="button" className={link} onClick={() => setStep("idle")}>
            Never mind
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex gap-4 px-1">
      {onAgain ? (
        <button type="button" className={link} onClick={onAgain}>
          Try again
        </button>
      ) : null}
      {step === "idle" ? (
        <button type="button" className={link} onClick={() => setStep("why")}>
          This was wrong
        </button>
      ) : (
        <span role="status" className="text-[13px] text-muted">
          {step === "sent"
            ? "Thank you. It's noted."
            : "That didn't save. Try later."}
        </span>
      )}
    </div>
  );
}

/** Shown while Assist or Associate works on a prompt: a turning spark and three bouncing dots. */
function Working({ who }: { who: string }) {
  return (
    <div
      role="status"
      className="assist-in flex items-center gap-2.5 px-1 text-[13px] text-muted"
    >
      <svg
        viewBox="0 0 24 24"
        className="assist-spark h-4 w-4 text-accent"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        aria-hidden="true"
      >
        <path
          d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"
          strokeLinejoin="round"
        />
      </svg>
      <span>{who} is working on it</span>
      <span className="flex gap-1" aria-hidden="true">
        <span className="assist-dot h-1.5 w-1.5 rounded-full bg-accent" />
        <span className="assist-dot h-1.5 w-1.5 rounded-full bg-accent" />
        <span className="assist-dot h-1.5 w-1.5 rounded-full bg-accent" />
      </span>
    </div>
  );
}

/** Assist's message box. Enter sends; Shift+Enter adds a line. */
export function Composer({
  onSend,
  busy,
  inputRef,
  placeholder = "Ask Assist, or tell it what to do…",
  unsent = null,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  inputRef?: React.Ref<HTMLTextAreaElement>;
  placeholder?: string;
  /** A message that couldn't be sent, put back so it isn't lost. */
  unsent?: string | null;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (unsent) setText((now) => now || unsent);
  }, [unsent]);
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || busy) return;
        onSend(text);
        setText("");
      }}
    >
      <textarea
        ref={inputRef}
        name="message"
        rows={1}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Message Assist"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="max-h-40 min-h-[40px] w-full resize-none rounded-lg border border-line bg-field px-3 py-2 text-sm text-ink outline-none [field-sizing:content] placeholder:text-faint focus:border-faint"
      />
      <button
        type="submit"
        disabled={busy || !text.trim()}
        className={buttonClass}
      >
        Send
      </button>
    </form>
  );
}
