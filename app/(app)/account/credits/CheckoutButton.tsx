"use client";

import { useActionState } from "react";

import { openCheckout, type BillingState } from "./actions";

export function CheckoutButton({ name, value, className, children }: { name: "plan" | "pack"; value: string; className: string; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<BillingState, FormData>(openCheckout, {});
  return (
    <form action={action}>
      <input type="hidden" name={name} value={value} />
      <button className={className} disabled={pending} aria-busy={pending}>
        {pending ? "Opening…" : children}
      </button>
      {state.error ? (
        <p role="alert" className="mt-1.5 text-[13px] text-bad">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
