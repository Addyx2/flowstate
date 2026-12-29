"use client";

import { useActionState } from "react";

import { linkAction } from "./actions";
import { buttonClass, cn, inputClass } from "@/components/ui";

export function LinkForm() {
  const [state, action, pending] = useActionState(linkAction, {} as { error?: string });
  return (
    <form action={action} className="space-y-4">
      <label className="block text-body text-muted">
        Flowstate password
        <input name="password" type="password" required autoComplete="current-password" className={cn(inputClass, "mt-1")} />
      </label>
      {state.error ? <p className="text-body text-bad">{state.error}</p> : null}
      <button disabled={pending} className={cn(buttonClass, "w-full")}>{pending ? "Linking…" : "Link and sign in"}</button>
    </form>
  );
}
