import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { RapportMark, ReadinessMark } from "@/components/Levels";
import { Badge, Details, Field, inputClass, linkClass } from "@/components/ui";
import { prisma } from "@/lib/db";
import { fmtRange, fmtTime, fullName } from "@/lib/format";
import { bookedShiftScores } from "@/lib/qualifiers";
import { suggestCarers } from "@/lib/shifts";
import { londonDay } from "@/lib/time";

import { bookInPanelAction, cancelInPanelAction, createShiftAction, moveInPanelAction, unassignInPanelAction } from "../actions";
import { Avatar } from "./Block";
import { Drawer } from "./Drawer";
import { ShiftForm } from "./ShiftForm";
import { dayLabel, href, type View } from "./view";

const STATUS = { OPEN: ["Open", "warn"], BOOKED: ["Booked", "info"], SUPPLIED: ["Agency worker", "info"], COMPLETED: ["Completed", "ok"], CANCELLED: ["Cancelled", "muted"] } as const;

export async function ShiftPanel({ agencyId, id, v }: { agencyId: string; id: string; v: View }) {
  const s = await prisma.shift.findFirst({
    where: { id, agencyId },
    include: { package: true, carer: true, jobRole: true, supplyRequests: { where: { status: { in: ["BOOKED", "DONE"] } }, include: { supplyAgency: true } } },
  });
  if (!s) return <Drawer title="Shift not found" close={href(v)}><p className="text-sm text-muted">It may have been removed.</p></Drawer>;
  const over = s.endAt < new Date();
  const canBook = !over && (s.status === "OPEN" || (s.status === "BOOKED" && !s.checkInAt));
  const [people, [score], clash] = await Promise.all([
    canBook ? suggestCarers(agencyId, s.id) : [],
    s.status === "BOOKED" ? bookedShiftScores(agencyId, { shiftIds: [s.id] }) : [],
    s.carerId
      ? prisma.shift.findMany({ where: { agencyId, carerId: s.carerId, id: { not: s.id }, status: { not: "CANCELLED" }, startAt: { lt: s.endAt }, endAt: { gt: s.startAt } }, include: { package: true } })
      : [],
  ]);
  const others = people.filter((p) => p.carerId !== s.carerId);
  const ready = others.filter((p) => !p.blockers.length);
  const blocked = others.filter((p) => p.blockers.length);
  const [label, tone] = STATUS[s.status];
  const agency = s.supplyRequests[0];
  const list = (
    <ul className="divide-y divide-divider">
      {ready.slice(0, 8).map((p) => (
        <li key={p.carerId} className="flex items-center justify-between gap-3 py-2.5">
          <span className="flex min-w-0 items-start gap-2.5">
            <Avatar name={p.name} />
            <span className="min-w-0 text-[14px]">
              {p.name} <RapportMark level={p.rapport} />
              <span className="block text-[12px] text-muted">{p.reasons.join(" · ") || "available"}</span>
            </span>
          </span>
          <ShiftForm action={bookInPanelAction} submit="Book" quiet className="shrink-0">
            <input type="hidden" name="shiftId" value={s.id} />
            <input type="hidden" name="carerId" value={p.carerId} />
          </ShiftForm>
        </li>
      ))}
    </ul>
  );
  return (
    <Drawer title={s.package.name} sub={[fmtRange(s.startAt, s.endAt), s.jobRole?.name].filter(Boolean).join(" · ")} close={href(v)}>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5 text-[15px]">
            {s.carer ? <Avatar name={fullName(s.carer)} /> : null}
            {s.carer ? (
              <Link href={`/workforce/directory/${s.carer.id}`} className={linkClass}>
                {fullName(s.carer)}
              </Link>
            ) : agency ? (
              `${agency.workerName ?? "Agency worker"}, ${agency.supplyAgency.name}`
            ) : (
              "Nobody booked yet"
            )}
          </span>
          <Badge tone={tone} raw>{label}</Badge>
        </div>
        {score ? (
          <div className="flex flex-wrap items-center gap-2">
            <ReadinessMark level={score.level} />
            <RapportMark level={score.rapport} />
            {score.reasons.length ? <span className="text-[12.5px] text-muted">{score.reasons.join(" · ")}</span> : null}
          </div>
        ) : null}
        {clash.length ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">Clashes with {clash.map((c) => `${c.package.name}, ${fmtRange(c.startAt, c.endAt)}`).join("; ")}.</p> : null}
        {s.checkInAt ? (
          <p className="text-[13px] text-muted">
            Checked in {fmtTime(s.checkInAt)}
            {s.checkOutAt ? `, out ${fmtTime(s.checkOutAt)}` : ""}
          </p>
        ) : null}
      </div>

      {s.status === "OPEN" && !over ? (
        <section>
          <h3 className="text-[15px] font-medium">Who could take it</h3>
          {ready.length ? list : <p className="mt-2 text-[13px] text-warn">Nobody is clear to work this.</p>}
          <Link href={`/supply/request?shift=${s.id}`} className={`${linkClass} mt-2 inline-block text-[13px]`}>
            Ask agencies →
          </Link>
        </section>
      ) : canBook && ready.length ? (
        <Details summary="Give it to someone else">{list}</Details>
      ) : null}
      {blocked.length ? (
        <Details summary="Who can't, and why">
          <ul className="space-y-1.5 text-[12.5px] text-muted">
            {blocked.map((p) => (
              <li key={p.carerId}>
                {p.name}: {p.blockers.join(", ")}
              </li>
            ))}
          </ul>
        </Details>
      ) : null}
      {s.status === "BOOKED" && !s.checkInAt && !over ? (
        <ShiftForm action={unassignInPanelAction} submit={`Take ${s.carer?.firstName ?? "carer"} off, leave it open`} quiet>
          <input type="hidden" name="shiftId" value={s.id} />
        </ShiftForm>
      ) : null}
      {canBook ? (
        <Details summary="Change the time">
          <ShiftForm action={moveInPanelAction} submit="Change time" quiet>
            <input type="hidden" name="shiftId" value={s.id} />
            <Field label="Date">
              <input name="date" type="date" required defaultValue={londonDay(s.startAt)} className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start">
                <input name="start" type="time" required defaultValue={fmtTime(s.startAt)} className={inputClass} />
              </Field>
              <Field label="End">
                <input name="end" type="time" required defaultValue={fmtTime(s.endAt)} className={inputClass} />
              </Field>
            </div>
            <p className="text-[12.5px] text-muted">
              {s.carer ? `${s.carer.firstName} stays on it if they're free then. ` : ""}An end before the start means it finishes the next day.
            </p>
          </ShiftForm>
        </Details>
      ) : null}
      {["OPEN", "BOOKED", "SUPPLIED"].includes(s.status) && !s.checkInAt ? (
        <Details summary="Cancel this shift">
          <ShiftForm action={cancelInPanelAction} submit="Cancel shift" quiet>
            <input type="hidden" name="shiftId" value={s.id} />
            <Field label="Who cancelled">
              <select name="by" className={inputClass}>
                <option value="AGENCY">We did</option>
                <option value="CLIENT">The client</option>
                {s.carerId ? <option value="CARER">The carer</option> : null}
              </select>
            </Field>
          </ShiftForm>
        </Details>
      ) : null}
      <Link href={`/shifts/${s.id}`} className={`${linkClass} inline-block text-[13px]`}>
        Full details →
      </Link>
    </Drawer>
  );
}

export async function AddPanel({ agencyId, day, carerId, packageId, v }: { agencyId: string; day: string; carerId?: string; packageId?: string; v: View }) {
  const [packages, carers, roles] = await Promise.all([
    prisma.package.findMany({ where: { agencyId, active: true }, orderBy: { name: "asc" } }),
    prisma.carer.findMany({ where: { agencyId, status: "ACTIVE" }, orderBy: { firstName: "asc" } }),
    prisma.jobRole.findMany({ where: { agencyId } }),
  ]);
  return (
    <Drawer title="Add a shift" sub={dayLabel(day)} close={href(v)}>
      <ActionForm key={`${day}-${carerId}-${packageId}`} action={createShiftAction} submit="Add shift">
        <Field label="Package">
          <select name="packageId" defaultValue={packageId} className={inputClass}>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <input name="date" type="date" required defaultValue={day} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start">
            <input name="start" type="time" required className={inputClass} />
          </Field>
          <Field label="End">
            <input name="end" type="time" required className={inputClass} />
          </Field>
        </div>
        <Field label="Carer">
          <select name="carerId" defaultValue={carerId ?? ""} className={inputClass}>
            <option value="">Leave open</option>
            {carers.map((c) => (
              <option key={c.id} value={c.id}>{fullName(c)}</option>
            ))}
          </select>
        </Field>
        <Field label="Role">
          <select name="jobRoleId" className={inputClass}>
            <option value="">—</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </Field>
        <p className="text-[12.5px] text-muted">An end before the start means it finishes the next day.</p>
      </ActionForm>
    </Drawer>
  );
}
