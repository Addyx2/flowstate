"use client";

import { useActionState } from "react";

import { setPasswordAction } from "./actions";
import { buttonClass, cn, inputClass, noticeClass } from "@/components/ui";

export function SetPasswordForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(setPasswordAction, {} as { error?: string });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <label className="block text-body text-muted">
        New password
        <input name="password" type="password" autoComplete="new-password" required minLength={10} className={cn(inputClass, "mt-1")} />
      </label>
      <label className="block text-body text-muted">
        Type it again
        <input name="confirm" type="password" autoComplete="new-password" required className={cn(inputClass, "mt-1")} />
      </label>
      {state.error ? <p className={noticeClass.bad}>{state.error}</p> : null}
      <button disabled={pending} className={cn(buttonClass, "w-full")}>
        {pending ? "Saving…" : "Set password and sign in"}
      </button>
    </form>
  );
}
