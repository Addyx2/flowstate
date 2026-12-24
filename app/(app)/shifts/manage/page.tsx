import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { RapportMark, ReadinessMark } from "@/components/Levels";
import { Badge, Details, Field, inputClass, linkClass, Page, PageHeader, Table, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDay, fmtTime, fullName, startOfWeek } from "@/lib/format";
import { agencyBankHolidays, ukDayKey } from "@/lib/integrations/bank-holidays";
import { bookedShiftScores } from "@/lib/qualifiers";

import { cancelAction, createShiftAction, unassignAction } from "../actions";

export const metadata = { title: "Manage shifts" };

const STATUS_TONE = { OPEN: "warn", BOOKED: "info", SUPPLIED: "info", COMPLETED: "ok", CANCELLED: "muted" } as const;
const STATUS_LABEL = { OPEN: "Open", BOOKED: "Booked", SUPPLIED: "Agency worker", COMPLETED: "Completed", CANCELLED: "Cancelled" } as const;

export default async function ManagePage({ searchParams }: { searchParams: Promise<{ week?: string; package?: string; carer?: string }> }) {
  const user = await requireOffice();
  const sp = await searchParams;
  const offset = Number.isFinite(Number(sp.week)) ? Number(sp.week) : 0;
  const from = startOfWeek(new Date());
  from.setDate(from.getDate() + offset * 7);
  const to = new Date(from.getTime() + 7 * 86_400_000);

  const [shifts, packages, carers, roles, holidays] = await Promise.all([
    prisma.shift.findMany({
      where: { agencyId: user.agencyId, startAt: { gte: from, lt: to }, packageId: sp.package || undefined, carerId: sp.carer || undefined },
      include: { package: true, carer: true, jobRole: true, supplyRequests: { where: { status: { in: ["BOOKED", "DONE"] } }, include: { supplyAgency: true } } },
      orderBy: { startAt: "asc" },
    }),
    prisma.package.findMany({ where: { agencyId: user.agencyId, active: true }, orderBy: { name: "asc" } }),
    prisma.carer.findMany({ where: { agencyId: user.agencyId, status: "ACTIVE" }, orderBy: { firstName: "asc" } }),
    prisma.jobRole.findMany({ where: { agencyId: user.agencyId } }),
    agencyBankHolidays(user.agencyId),
  ]);
  const booked = shifts.filter((s) => s.status === "BOOKED").map((s) => s.id);
  const scores = new Map((booked.length ? await bookedShiftScores(user.agencyId, { shiftIds: booked }) : []).map((x) => [x.shift.id, x]));
  const q = (week: number) => `?${new URLSearchParams({ week: String(week), ...(sp.package ? { package: sp.package } : {}), ...(sp.carer ? { carer: sp.carer } : {}) })}`;
  const filterName = sp.package ? packages.find((p) => p.id === sp.package)?.name : sp.carer ? fullName(carers.find((c) => c.id === sp.carer) ?? { firstName: "", lastName: "" }) : null;

  return (
    <Page>
      <PageHeader
        eyebrow="SHIFTS // MANAGE"
        title="Manage shifts"
        intro={`Week of ${fmtDay(from)}${filterName ? ` · ${filterName}` : ""}`}
        actions={
          <div className="flex gap-4 text-[13px]">
            <Link className={linkClass} href={q(offset - 1)}>
              ← Previous
            </Link>
            <Link className={linkClass} href={q(0)}>
              This week
            </Link>
            <Link className={linkClass} href={q(offset + 1)}>
              Next →
            </Link>
            {filterName ? (
              <Link className={linkClass} href={`?week=${offset}`}>
                Clear filter
              </Link>
            ) : null}
          </div>
        }
      />

      <div className="mb-4">
        <Details summary="Add a shift">
          <ActionForm action={createShiftAction} submit="Add shift">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Package">
                <select name="packageId" defaultValue={sp.package} className={inputClass}>
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input name="date" type="date" required className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start">
                  <input name="start" type="time" required className={inputClass} />
                </Field>
                <Field label="End">
                  <input name="end" type="time" required className={inputClass} />
                </Field>
              </div>
              <Field label="Role">
                <select name="jobRoleId" className={inputClass}>
                  <option value="">—</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Carer (optional)">
                <select name="carerId" className={inputClass}>
                  <option value="">Leave open</option>
                  {carers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fullName(c)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </ActionForm>
        </Details>
      </div>

      <Table head={["When", "Package", "Carer", "Status", "Readiness", "Rapport", "Visit", ""]} empty="No shifts this week.">
        {shifts.map((s) => {
          const lateMins = s.checkInAt ? Math.round((s.checkInAt.getTime() - s.startAt.getTime()) / 60_000) : null;
          const missed = !s.checkInAt && s.status === "BOOKED" && s.startAt.getTime() + 15 * 60_000 < Date.now();
          const holiday = holidays.days.get(ukDayKey(s.startAt));
          const q8 = scores.get(s.id);
          return (
            <tr key={s.id}>
              <Td className="whitespace-nowrap">
                <Link href={`/shifts/${s.id}`} className="hover:text-accent">
                  {fmtDay(s.startAt)}
                </Link>
                <span className="block text-xs text-muted">
                  {fmtTime(s.startAt)}–{fmtTime(s.endAt)}
                </span>
                {holiday ? (
                  <span className="mt-1 block" title={holiday}>
                    <Badge tone="info">Bank holiday</Badge>
                  </span>
                ) : null}
              </Td>
              <Td>
                <Link href={`?week=${offset}&package=${s.packageId}`} className={linkClass}>
                  {s.package.name}
                </Link>
                {s.jobRole ? <span className="block text-xs text-muted">{s.jobRole.name}</span> : null}
              </Td>
              <Td>
                {s.carer ? (
                  <Link href={`?week=${offset}&carer=${s.carerId}`} className={linkClass}>
                    {fullName(s.carer)}
                  </Link>
                ) : s.supplyRequests[0] ? (
                  <Link href="/supply/manage" className={linkClass}>
                    {s.supplyRequests[0].workerName ?? "Agency worker"}
                    <span className="block text-xs text-muted">{s.supplyRequests[0].supplyAgency.name}</span>
                  </Link>
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <Badge tone={STATUS_TONE[s.status]} raw>{STATUS_LABEL[s.status]}</Badge>
                {s.cancelledBy ? <span className="block text-xs text-muted">by {s.cancelledBy.toLowerCase()}</span> : null}
              </Td>
              <Td>
                {q8 ? (
                  <Link href={`/shifts/${s.id}?tab=qualifiers`} title={q8.reasons.join(" · ") || "Nothing to watch"}>
                    <ReadinessMark level={q8.level} />
                  </Link>
                ) : (
                  <span className="text-faint">—</span>
                )}
              </Td>
              <Td>{q8 ? <RapportMark level={q8.rapport} /> : <span className="text-faint">—</span>}</Td>
              <Td>
                {missed ? <Badge tone="bad">NOT CHECKED IN</Badge> : lateMins === null ? <span className="text-faint">—</span> : lateMins > 10 ? <Badge tone="warn">{lateMins} MIN LATE</Badge> : <Badge tone="ok">ON TIME</Badge>}
              </Td>
              <Td className="text-right">
                {s.status === "BOOKED" || s.status === "OPEN" || s.status === "SUPPLIED" ? (
                  <div className="flex justify-end gap-3 text-[13px]">
                    {s.status === "BOOKED" ? (
                      <form action={unassignAction}>
                        <input type="hidden" name="shiftId" value={s.id} />
                        <button className="text-muted hover:text-ink">Unassign</button>
                      </form>
                    ) : s.status === "OPEN" ? (
                      <>
                        <Link href="/shifts/open" className="text-accent">
                          Fill
                        </Link>
                        <Link href={`/supply/request?shift=${s.id}`} className="text-accent">
                          Ask agencies
                        </Link>
                      </>
                    ) : null}
                    <form action={cancelAction}>
                      <input type="hidden" name="shiftId" value={s.id} />
                      <input type="hidden" name="by" value="AGENCY" />
                      <button className="text-muted hover:text-bad">Cancel</button>
                    </form>
                  </div>
                ) : null}
              </Td>
            </tr>
          );
        })}
      </Table>
    </Page>
  );
}
