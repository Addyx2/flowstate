"use client";

import { useState, useTransition } from "react";

import type { FormState } from "@/components/ActionForm";
import { ghostButtonClass } from "@/components/ui";

import { undoAction } from "./actions";

/** Puts the last change back. Works for a day, unless someone has changed the shift since. */
export function Undo({ id, onDone }: { id: string; onDone: (said: string) => void }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (error) return <span className="max-w-60 text-[13px] text-bad">{error}.</span>;
  return (
    <button
      type="button"
      disabled={pending}
      className={ghostButtonClass}
      onClick={() =>
        start(async () => {
          const r = await undoAction(id).catch((): FormState => ({ error: "That didn't go through" }));
          if (r.ok) onDone(`${r.ok}.`);
          else setError(r.error ?? "That didn't go through");
        })
      }
    >
      {pending ? "Undoing…" : "Undo"}
    </button>
  );
}
