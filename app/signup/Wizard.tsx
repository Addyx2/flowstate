"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import { buttonClass, cn, inputClass } from "@/components/ui";

import { createOrganisation, importCarers, type CreateOrgState, type ImportState } from "./actions";

const STEPS = ["Organisation", "Carers", "Done"];

/** Pleasant's onboarding wizard, in Flowstate's style: organisation, then carers, then done. */
export function Wizard({ startedWithSession, needsCode }: { startedWithSession: boolean; needsCode: boolean }) {
  const [step, setStep] = useState(startedWithSession ? 1 : 0);
  const [org, orgAction, orgPending] = useActionState(createOrganisation, {} as CreateOrgState);
  const [imp, impAction, impPending] = useActionState(importCarers, {} as ImportState);

  useEffect(() => {
    if (org.ok && step === 0) setStep(1);
  }, [org.ok, step]);
  useEffect(() => {
    if (imp.ok && step === 1) setStep(2);
  }, [imp.ok, step]);

  return (
    <div>
      <ol className="mb-8 flex items-center gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-[12px]",
                i < step ? "bg-ink text-white" : i === step ? "border border-ink text-ink" : "border border-line text-faint",
              )}
            >
              {i < step ? "✓" : i + 1}
            </span>
            <span className={cn("text-[13px]", i === step ? "text-ink" : "text-faint")}>{label}</span>
            {i < STEPS.length - 1 ? <span className="mx-1 h-px w-6 bg-line" /> : null}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <form action={orgAction} className="space-y-4">
          {needsCode ? (
            <label className="block text-[13px] text-muted">
              Invite code
              <input name="code" required autoComplete="off" className={cn(inputClass, "mt-1")} />
            </label>
          ) : null}
          <label className="block text-[13px] text-muted">
            Organisation name
            <input name="organisation" required placeholder="e.g. Fernley Home Care" defaultValue={org.values?.organisation} className={cn(inputClass, "mt-1")} />
          </label>
          <label className="block text-[13px] text-muted">
            Your name
            <input name="name" required autoComplete="name" defaultValue={org.values?.name} className={cn(inputClass, "mt-1")} />
          </label>
          <label className="block text-[13px] text-muted">
            Work email (use the one you have for Aultrum ID)
            <input name="email" type="email" required autoComplete="username" defaultValue={org.values?.email} className={cn(inputClass, "mt-1")} />
          </label>
          <label className="block text-[13px] text-muted">
            Password
            <input name="password" type="password" required minLength={10} autoComplete="new-password" placeholder="At least 10 characters" className={cn(inputClass, "mt-1")} />
          </label>
          {org.error ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{org.error}</p> : null}
          <div className="flex items-center justify-between pt-2">
            <Link href="/login" className="text-[13px] text-muted hover:text-ink">
              Already have an account?
            </Link>
            <button disabled={orgPending} className={buttonClass}>
              {orgPending ? "Creating…" : "Create organisation →"}
            </button>
          </div>
        </form>
      ) : null}

      {step === 1 ? (
        <form action={impAction} className="space-y-4">
          <label className="block text-[13px] text-muted">
            Paste your carers (from a spreadsheet, as CSV)
            <textarea
              name="csv"
              rows={9}
              spellCheck={false}
              placeholder={"First name,Last name,Email,Mobile,Role,Postcode\nGrace,Miller,grace@agency.co.uk,07700 900123,Care assistant,S10 2AA"}
              className={cn(inputClass, "mt-1 font-mono text-[12px]")}
            />
          </label>
          <p className="text-[12px] text-faint">
            Needs a first and last name (or one Name column). Email, mobile, role and postcode are optional — postcodes give you travel distance. Everyone starts in Onboarding.
          </p>
          {imp.error ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{imp.error}</p> : null}
          {imp.problems?.length ? (
            <div className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
              <p>Rows skipped:</p>
              <ul className="mt-1 list-disc pl-5 text-[12px]">
                {imp.problems.slice(0, 6).map((p) => (
                  <li key={p.line}>
                    Line {p.line}: {p.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex items-center justify-between pt-2">
            <Link href="/watchboard" className="text-[13px] text-muted hover:text-ink">
              Add carers later
            </Link>
            <button disabled={impPending} className={buttonClass}>
              {impPending ? "Importing…" : "Import carers →"}
            </button>
          </div>
        </form>
      ) : null}

      {step === 2 ? (
        <div>
          <h2 className="font-serif text-[26px] leading-tight">
            {imp.imported ? `You're set up with ${imp.imported} carer${imp.imported === 1 ? "" : "s"}.` : "You're set up."}
          </h2>
          <p className="mt-2 text-[14px] text-muted">
            {imp.skipped ? `${imp.skipped} were already here and left as they were. ` : ""}
            Next: record their checks in Onboarding, create your Packages, then build the rota.
          </p>
          <div className="mt-6 flex gap-2">
            <Link href="/workforce/onboarding" className={buttonClass}>
              Go to Onboarding
            </Link>
            <Link href="/watchboard" className="rounded-lg border border-line bg-card px-3.5 py-2 text-sm hover:border-faint">
              Open the Watchboard
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
