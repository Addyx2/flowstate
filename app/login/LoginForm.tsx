"use client";

import { useActionState } from "react";

import { loginAction, type LoginState } from "./actions";
import { buttonClass, cn, inputClass, noticeClass } from "@/components/ui";

export function LoginForm({ next, demo = false }: { next?: string; demo?: boolean }) {
  const [state, formAction, pending] = useActionState(loginAction, {} as LoginState);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <label className="block text-body text-muted">
        Work email
        <input name="email" type="email" autoComplete="username" required defaultValue={state.email ?? (demo ? "admin@flowstate.demo" : undefined)} className={cn(inputClass, "mt-1")} />
      </label>
      <label className="block text-body text-muted">
        Password
        <input name="password" type="password" autoComplete="current-password" required defaultValue={demo ? "flowstate123" : undefined} className={cn(inputClass, "mt-1")} />
      </label>
      {state.error ? <p className={noticeClass.bad}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={cn(buttonClass, "w-full")}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
