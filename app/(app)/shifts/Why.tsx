"use client";

import { useState, useTransition } from "react";

import type { FormState } from "@/components/ActionForm";
import { chipClass, cn } from "@/components/ui";
import { REASON_KEYS, REASONS, type Reason } from "@/lib/decision-words";

import { sayWhyAction } from "./actions";

/** One press says why someone was chosen. A fixed list, so nobody's care is ever typed here. */
export function Why({ id, ask, saved }: { id: string; ask: string; saved?: Reason }) {
  const [reason, setReason] = useState(saved);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const pick = (r: Reason) =>
    start(async () => {
      const result = await sayWhyAction({ decisionId: id, reason: r }).catch((): FormState => ({ error: "That didn't save. Try again." }));
      setError(result.error);
      if (!result.error) setReason(r);
    });
  return (
    <fieldset disabled={pending} className="space-y-2">
      <legend className="mb-2 text-body text-muted">{ask}</legend>
      <div className="flex flex-wrap gap-2">
        {REASON_KEYS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => pick(r)}
            className={chipClass(reason === r)}
          >
            {REASONS[r]}
          </button>
        ))}
      </div>
      <p role="status" className="text-body">
        {error ? <span className="text-bad">{error}</span> : reason && !saved ? <span className="text-ok">Saved. Thank you.</span> : null}
      </p>
    </fieldset>
  );
}
