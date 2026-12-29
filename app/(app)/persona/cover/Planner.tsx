"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import type { FormState } from "@/components/ActionForm";
import { buttonClass, inputClass, linkClass } from "@/components/ui";
import type { CoverPlan } from "@/lib/cover";

import { offerTexts, Texts } from "../../shifts/Texts";
import { approveCover } from "./actions";

/** The plan, visit by visit. Change any row, then approve it once. */
export function Planner({ plan: made, demo }: { plan: CoverPlan; demo: boolean }) {
  // The plan as it was made: approving it changes the rota, and the page with it.
  const [plan] = useState(made);
  const [picks, setPicks] = useState<Record<string, string>>(() => Object.fromEntries(plan.steps.map((s) => [s.shiftId, s.pick?.carerId ?? "open"])));
  const [done, setDone] = useState<FormState>({});
  const [pending, start] = useTransition();
  const covered = plan.steps.filter((s) => picks[s.shiftId] !== "open").length;

  const approve = () =>
    start(async () => {
      const moves = plan.steps.map((s) => ({ shiftId: s.shiftId, to: picks[s.shiftId]! })).filter((m) => plan.away || m.to !== "open");
      const r = await approveCover({ moves, ...(plan.away ? { awayCarerId: plan.away.carerId, from: plan.away.from, to: plan.away.to } : {}) }).catch((): FormState => ({ error: "We couldn't tell if that went through. Check the rota before trying again." }));
      setDone(r);
      offerTexts(r);
    });

  const n = plan.steps.length + plan.more;
  if (!plan.steps.length) return <p>{plan.away ? `${plan.away.name} has no visits to cover on those days.` : "Every shift in the next two days has someone."}</p>;
  return (
    <>
      {done.ok ? null : (
        <p className="mb-3">
          {plan.away ? `${plan.away.name} has ` : ""}
          {n} {n === 1 ? "visit" : "visits"}
          {plan.away ? "" : " with nobody booked"}. This plan covers {covered}.{plan.more ? ` It holds the first ${plan.steps.length}: approve it, then plan the rest.` : ""}
        </p>
      )}
      {done.ok ? (
        <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
          <p role="status">{done.ok}</p>
          <p className="mt-2 text-body text-muted">
            See it on the{" "}
            <Link href="/shifts/rotas" className={linkClass}>
              rota
            </Link>
            . For anything still open,{" "}
            <Link href="/shifts/open" className={linkClass}>
              ask an agency
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {plan.steps.map((s) => {
              const options = [...(s.pick ? [s.pick] : []), ...s.others];
              const chosen = options.find((o) => o.carerId === picks[s.shiftId]);
              return (
                <li key={s.shiftId} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-6 py-4">
                  <div className="min-w-0 flex-1 basis-52">
                    <Link href={`/shifts/${s.shiftId}`} className="tap hover:text-accent">
                      {s.package}
                    </Link>
                    <p className="text-body text-muted">{s.when}</p>
                  </div>
                  <div className="w-full sm:w-80">
                    {options.length ? (
                      <>
                        <select aria-label={`Who takes ${s.package}, ${s.when}`} value={picks[s.shiftId]} onChange={(e) => setPicks({ ...picks, [s.shiftId]: e.target.value })} className={inputClass}>
                          {options.map((o, i) => (
                            <option key={o.carerId} value={o.carerId}>
                              {o.name}
                              {i === 0 ? " (first suggestion)" : ""}
                            </option>
                          ))}
                          <option value="open">Leave open</option>
                        </select>
                        <p className="mt-1 text-caption text-muted">{chosen ? chosen.why.join(" · ") || "available" : "Nobody will be booked."}</p>
                      </>
                    ) : (
                      <p className="text-body text-warn">Nobody is clear to work this, so it stays open. {s.stuck.length ? `Why: ${s.stuck.join(", ")}.` : ""}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button type="button" disabled={pending || (!plan.away && !covered)} onClick={approve} className={buttonClass}>
              {pending ? "Working…" : `Approve: ${covered} of ${plan.steps.length} covered`}
            </button>
            <p className="text-body text-muted">Nothing changes until you approve. You can undo it for a day.</p>
          </div>
          {done.error ? (
            <p role="alert" className="mt-3 text-body text-bad">
              {done.error}
            </p>
          ) : null}
        </>
      )}
      <Texts demo={demo} onUndone={() => setDone({})} />
    </>
  );
}
