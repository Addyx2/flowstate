"use client";

import { useState, useTransition } from "react";

import { ActionForm, type FormState } from "@/components/ActionForm";

import { cn } from "@/components/ui";

import { offerTexts } from "./Texts";

/**
 * An ActionForm for a change to a shift. The panel redraws as soon as it's
 * done, which can take this form away, so the texts are handed to the page.
 */
export function ShiftForm({ action, ...rest }: React.ComponentProps<typeof ActionForm>) {
  return (
    <ActionForm
      {...rest}
      action={async (prev: FormState, formData: FormData) => {
        const result = await action(prev, formData);
        offerTexts(result);
        return result;
      }}
    />
  );
}

/** The same as a plain word in a table row, such as "Unassign". */
export function ShiftButton({ action, fields, label, className }: { action: React.ComponentProps<typeof ActionForm>["action"]; fields: Record<string, string>; label: string; className?: string }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        className={cn("tap", className)}
        onClick={() =>
          start(async () => {
            const form = new FormData();
            for (const [k, v] of Object.entries(fields)) form.set(k, v);
            const result = await action({}, form).catch((): FormState => ({ error: "That didn't go through. Try again." }));
            setError(result.error);
            offerTexts(result);
          })
        }
      >
        {pending ? "Saving…" : label}
      </button>
      {error ? <span className="block text-caption text-bad">{error}</span> : null}
    </span>
  );
}
