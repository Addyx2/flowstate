"use client";

import { useActionState } from "react";

import type { AskWhy } from "@/lib/decision-words";
import type { DraftText } from "@/lib/shift-texts";

import { buttonClass, cn, ghostButtonClass } from "./ui";

export interface FormState {
  error?: string;
  ok?: string;
  /** Carers a shift change affects, with a text ready for each (D89). */
  texts?: DraftText[];
  /** Someone other than the first suggestion was booked (D91). */
  why?: AskWhy;
  /** Set when it can be undone (D94). */
  undoId?: string;
}

/** A form bound to a server action that returns { error } or { ok }. */
export function ActionForm({
  action,
  submit,
  children,
  className,
  quiet = false,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  submit: string;
  children: React.ReactNode;
  className?: string;
  /** An outline button, for secondary actions. */
  quiet?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={cn("space-y-3", className)}>
      {children}
      {state.error ? <p className="text-body text-bad">{state.error}</p> : null}
      {state.ok ? <p className="text-body text-ok">{state.ok}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className={quiet ? ghostButtonClass : buttonClass}
      >
        {pending ? "Saving…" : submit}
      </button>
    </form>
  );
}
