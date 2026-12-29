import { buttonClass, Empty, Field, inputClass, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { MAX_DAYS, planAway, planOpen } from "@/lib/cover";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import { londonDay } from "@/lib/time";

import { Planner } from "./Planner";

export const metadata = { title: "Plan cover" };
export const dynamic = "force-dynamic";

const isDay = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** One whole job: a carer can't work, or shifts are open (D94). */
export default async function CoverPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireOffice();
  const q = await searchParams;
  const today = londonDay();
  const from = isDay(q.from) ? q.from! : today;
  const to = isDay(q.to) ? q.to! : from;
  const [carers, plan] = await Promise.all([
    prisma.carer.findMany({ where: { agencyId: user.agencyId, status: "ACTIVE" }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
    q.open ? planOpen(user.agencyId) : q.carer ? planAway(user.agencyId, q.carer.slice(0, 64), from, to) : undefined,
  ]);

  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // COVER"
        title={q.open ? "Cover the open shifts" : "A carer can't work"}
        intro={q.open ? "Shifts in the next two days with nobody booked, and who could take each." : "Persona looks at every visit they have, finds who can take each one, and gives you one plan to approve. You don't need to say why they're off."}
      />
      {q.open ? null : (
        <form className="mb-8 grid items-end gap-3 rounded-2xl border border-line bg-card p-4 sm:p-6 sm:grid-cols-[1fr_auto_auto_auto]">
          <Field label="Who can't work?">
            <select name="carer" required defaultValue={q.carer ?? ""} className={inputClass}>
              <option value="" disabled>
                Choose a carer
              </option>
              {carers.map((c) => (
                <option key={c.id} value={c.id}>
                  {fullName(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input type="date" name="from" required min={today} defaultValue={from} className={inputClass} />
          </Field>
          <Field label="To, including">
            <input type="date" name="to" required min={today} defaultValue={to} className={inputClass} />
          </Field>
          <button className={buttonClass}>Make a plan</button>
        </form>
      )}
      {plan === null ? <Empty>Check the dates: the last day can&apos;t be before the first, and a plan covers up to {MAX_DAYS} days.</Empty> : null}
      {plan ? <Planner key={`${q.carer}-${from}-${to}-${q.open}`} plan={plan} demo={!!user.agency.demoForId} /> : null}
    </Page>
  );
}
