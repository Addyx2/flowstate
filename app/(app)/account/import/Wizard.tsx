"use client";

import { useActionState, useState } from "react";

import { Badge, buttonClass, cn, ghostButtonClass, inputClass } from "@/components/ui";
import { IMPORT_KINDS, type ImportKind } from "@/lib/import";

import { checkImport, runImport, type CheckState } from "./actions";

/** Pleasant's import wizard, in Flowstate's style: choose, check, then import. */
export function ImportWizard({ initial }: { initial: ImportKind }) {
  const [kind, setKind] = useState<ImportKind>(initial);
  const [state, action, pending] = useActionState(checkImport, {} as CheckState);
  const active = IMPORT_KINDS.find((k) => k.kind === kind)!;
  const p = state.plan?.kind === kind ? state.plan : undefined;

  return (
    <div className="space-y-6">
      <div className="inline-flex gap-1 rounded-xl border border-line bg-card p-1">
        {IMPORT_KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            onClick={() => setKind(k.kind)}
            className={cn("rounded-lg px-3 py-1.5 text-[13px]", kind === k.kind ? "bg-ink text-white" : "text-muted hover:bg-hover hover:text-ink")}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl bg-subtle p-4">
        <p className="text-[13px] text-ink">Columns we look for</p>
        <p className="mt-1 text-[13px] text-muted">{active.columns}</p>
        <p className="mt-2 text-[12px] text-faint">
          Headings are matched loosely (First name, FirstName, first_name all work). Dates are DD/MM/YYYY, times 24-hour. Extra columns are ignored.
          {kind === "packages" ? " Columns about the person's health, needs or medication are never imported — they stay in your care-records system." : ""}
          {kind === "visits" ? " Import Packages and carers first: visits are matched to them by name (carers by name or email)." : ""}
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-card p-3 text-[11px] text-muted">{active.example}</pre>
      </div>

      <form action={action} className="space-y-3">
        <input type="hidden" name="kind" value={kind} />
        <label className="block text-[13px] text-muted">
          CSV file (export from Birdie, Access, PASS or a spreadsheet)
          <input name="file" type="file" accept=".csv,text/csv" className={cn(inputClass, "mt-1 file:mr-3 file:rounded-md file:border-0 file:bg-subtle file:px-3 file:py-1 file:text-[12px]")} />
        </label>
        <label className="block text-[13px] text-muted">
          …or paste the rows
          <textarea name="paste" rows={5} spellCheck={false} className={cn(inputClass, "mt-1 font-mono text-[12px]")} />
        </label>
        {state.error ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p> : null}
        <button disabled={pending} className={ghostButtonClass}>
          {pending ? "Checking…" : "Check the file"}
        </button>
      </form>

      {p && state.sessionId ? (
        <div className="rounded-2xl border border-line bg-card p-6">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <p>
              <span className="font-serif text-[34px] leading-none">{p.toCreate}</span>
              <span className="ml-2 text-[14px] text-muted">ready to import</span>
            </p>
            {p.alreadyHere ? <p className="text-[13px] text-muted">{p.alreadyHere} already in Flowstate (skipped)</p> : null}
            {p.issues.length ? <p className="text-[13px] text-warn">{p.issues.length} rows can&apos;t be read</p> : null}
          </div>

          {p.skippedColumns.length ? (
            <p className="mt-4 rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-accent">
              Left out, because they&apos;re care records: {p.skippedColumns.join(", ")}.
            </p>
          ) : null}
          {p.unknownPackages?.length ? (
            <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
              Not in Flowstate yet, so their visits are skipped: {p.unknownPackages.join(", ")}. Import those Packages first, then check this file again.
            </p>
          ) : null}
          {p.kind === "visits" ? (
            <p className="mt-3 text-[13px] text-muted">
              {p.pastVisits ? `${p.pastVisits} past visit${p.pastVisits === 1 ? " comes" : "s come"} in as done and count${p.pastVisits === 1 ? "s" : ""} toward continuity. ` : ""}
              {p.openVisits ? `${p.openVisits} future visit${p.openVisits === 1 ? " has" : "s have"} no matching carer and will be open.` : ""}
            </p>
          ) : null}

          {p.sample.length ? (
            <ul className="mt-4 space-y-1 text-[13px]">
              {p.sample.map((s) => (
                <li key={s} className="text-ink">
                  <Badge tone="ok">new</Badge> <span className="ml-1">{s}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {p.issues.length ? (
            <ul className="mt-4 space-y-1 text-[12px] text-muted">
              {p.issues.slice(0, 8).map((i) => (
                <li key={`${i.line}-${i.message}`}>
                  Line {i.line}: {i.message}
                </li>
              ))}
            </ul>
          ) : null}

          {p.toCreate ? (
            <form action={runImport} className="mt-6 flex flex-wrap items-center gap-4 border-t border-divider pt-5">
              <input type="hidden" name="sessionId" value={state.sessionId} />
              {p.kind === "visits" ? (
                <label className="flex items-center gap-2 text-[13px] text-muted">
                  <input type="checkbox" name="teams" value="yes" defaultChecked className="h-4 w-4 accent-ink" />
                  Add each carer to the teams of the Packages they visit
                </label>
              ) : null}
              <button className={buttonClass}>Import {p.toCreate}</button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
