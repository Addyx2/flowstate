"use client";

import { useActionState, useState } from "react";

import { buttonClass } from "@/components/ui";

import { askAgencies, type SendState } from "../actions";

/** Ask agencies to cover one shift; afterwards, each agency's link to copy. */
export function AskForm({ shiftId, agencies }: { shiftId: string; agencies: { id: string; name: string; email: string | null; asked: string | null }[] }) {
  const [state, action, pending] = useActionState<SendState, FormData>(askAgencies, {});
  const [copied, setCopied] = useState<string | null>(null);
  const askable = agencies.filter((a) => !a.asked);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="shiftId" value={shiftId} />
      <ul className="space-y-2">
        {agencies.map((a, i) => (
          <li key={a.id}>
            <label className={`flex items-center gap-2 text-body ${a.asked ? "text-faint" : "text-ink"}`}>
              <input type="checkbox" name="supplyAgencyId" value={a.id} defaultChecked={!a.asked && i < 3} disabled={!!a.asked} />
              <span className="w-5 text-right text-caption text-faint">{i + 1}</span>
              {a.name}
              <span className="text-caption text-faint">{a.asked ? `· ${a.asked}` : a.email ? "· by email" : "· link to send yourself"}</span>
            </label>
          </li>
        ))}
      </ul>
      {state.error ? <p className="text-body text-bad">{state.error}</p> : null}
      {state.ok ? <p className="text-body text-ok">{state.ok}</p> : null}
      {state.sent?.filter((s) => !s.emailed).map((s) => (
        <div key={s.url} className="rounded-lg bg-subtle px-3 py-2">
          <p className="text-body text-ink">{s.agency}</p>
          <div className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate text-caption text-muted">{s.url}</code>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(s.url).then(() => setCopied(s.url))}
              className="tap shrink-0 text-body text-accent hover:underline"
            >
              {copied === s.url ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      ))}
      {askable.length ? (
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Asking…" : "Ask these agencies"}
        </button>
      ) : null}
    </form>
  );
}
