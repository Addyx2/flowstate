import { ActionForm } from "@/components/ActionForm";
import { Empty, Field, inputClass, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago } from "@/lib/format";
import { lessonsFor, NEEDS_DECISIONS } from "@/lib/learning";
import { teamNotes } from "@/lib/memory";
import { readTuning, TUNABLE, TUNABLES } from "@/lib/tuning";

import { forgetAction, rememberAction, tuneAction } from "./actions";

export const metadata = { title: "Memory" };
export const dynamic = "force-dynamic";

/** What the office has told Persona, and what its decisions have taught it (D95). */
export default async function MemoryPage() {
  const user = await requireOffice();
  const [notes, lessons, packages] = await Promise.all([teamNotes(user.agencyId), lessonsFor(user.agencyId), prisma.package.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const tuning = readTuning(user.agency.suggestTuning);
  const changed = TUNABLES.filter((k) => tuning[k].amount !== "normal");
  const admin = user.role === "ADMIN";

  return (
    <Page>
      <PageHeader eyebrow="PERSONA // MEMORY" title="Memory" intro="How your office does things, remembered for everyone. Persona uses this in every answer. Arrangements only: nothing about anyone's health or care." />
      <ActionForm action={rememberAction} submit="Remember this" className="mb-6 rounded-2xl border border-line bg-card p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
          <Field label="What should Persona remember?">
            <input name="text" required maxLength={240} placeholder="Ring the family before 9 if a visit will be late" className={inputClass} />
          </Field>
          <Field label="About">
            <select name="packageId" defaultValue="" className={inputClass}>
              <option value="">Everyone</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </ActionForm>
      {notes.length ? (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
              <div className="min-w-0 flex-1">
                <p>
                  {n.package ? <span className="text-muted">{n.package.name}: </span> : null}
                  {n.text}
                </p>
                <p className="text-caption text-faint">
                  {n.byName}, {ago(n.createdAt)}
                </p>
              </div>
              <ActionForm action={forgetAction} submit="Forget" quiet>
                <input type="hidden" name="noteId" value={n.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nothing yet. Tell Persona how your office does things.</Empty>
      )}

      <section aria-labelledby="learned" className="mt-12">
        <h2 id="learned" className="font-serif text-title3">
          Learned from your decisions
        </h2>
        <p className="mb-3 text-body text-muted">When you choose someone else for the same reason again and again, Persona suggests weighing it more. An admin decides.</p>
        <div className="space-y-3">
          {lessons.map((l) => (
            <div key={l.what} className="rounded-2xl border border-line bg-card p-4 sm:p-6">
              <p>
                Weigh {TUNABLE[l.what]} {l.to} when suggesting carers?
              </p>
              <p className="mb-3 text-body text-muted">{l.because}</p>
              {admin ? (
                <ActionForm action={tuneAction} submit="Agree" quiet>
                  <input type="hidden" name="what" value={l.what} />
                  <input type="hidden" name="amount" value={l.to} />
                </ActionForm>
              ) : (
                <p className="text-body text-muted">Ask an admin to agree this.</p>
              )}
            </div>
          ))}
          {changed.map((k) => (
            <div key={k} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 sm:p-6">
              <p>
                Suggestions weigh {TUNABLE[k]} {tuning[k].amount}.
              </p>
              {admin ? (
                <ActionForm action={tuneAction} submit="Put back to normal" quiet>
                  <input type="hidden" name="what" value={k} />
                  <input type="hidden" name="amount" value="normal" />
                </ActionForm>
              ) : null}
            </div>
          ))}
          {!lessons.length && !changed.length ? <p className="text-body">Nothing yet. It needs at least {NEEDS_DECISIONS} bookings, with reasons given for some.</p> : null}
        </div>
      </section>
    </Page>
  );
}
