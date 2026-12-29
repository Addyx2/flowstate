import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import { cn, Details, Empty, Field, inputClass } from "@/components/ui";
import { hoursLabel, lineClashes, minutes } from "@/lib/calendar";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";

import { addRotaLineAction, createRotaAction, generateAction, removeRotaLineAction } from "../actions";
import { addClass, Avatar } from "./Block";
import { Drawer } from "./Drawer";
import { href, type Params, type View } from "./view";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Generate({ rotaId, week, submit }: { rotaId: string; week: 0 | 1; submit: string }) {
  return (
    <ActionForm action={generateAction} submit={submit} quiet>
      <input type="hidden" name="rotaId" value={rotaId} />
      <input type="hidden" name="week" value={week} />
    </ActionForm>
  );
}

/** The week that repeats: each Package's usual visits, which real shifts are made from. */
export async function Pattern({ agencyId, v, sp }: { agencyId: string; v: View; sp: Params }) {
  const [rotas, packages, carers, roles] = await Promise.all([
    prisma.rota.findMany({
      where: { agencyId, active: true },
      include: { package: true, lines: { include: { carer: true, jobRole: true }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] } },
      orderBy: [{ package: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.package.findMany({ where: { agencyId, active: true }, orderBy: { name: "asc" } }),
    prisma.carer.findMany({ where: { agencyId, status: "ACTIVE" }, orderBy: { firstName: "asc" } }),
    prisma.jobRole.findMany({ where: { agencyId } }),
  ]);
  const clash = lineClashes(rotas.flatMap((r) => r.lines));
  const shown = rotas.filter((r) => r.package.name.toLowerCase().includes(v.q.toLowerCase()));
  const picked = rotas.find((r) => r.id === sp.rota);
  const line = picked?.lines.find((l) => l.id === sp.line);
  const weekday = Number(sp.weekday);
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-muted">
        Each Package&apos;s usual week. Making a week of shifts books the usual carer where they&apos;re clear to work, leaves the rest open, and skips any already there.
      </p>
      {shown.length === 0 ? <Empty>{v.q ? "No Package by that name has a rota." : "No rotas yet."}</Empty> : (
        <div className="max-h-[calc(100vh-8rem)] overflow-auto rounded-2xl border border-line bg-card" tabIndex={0} role="region" aria-label="Repeating week">
          <table className="w-full min-w-[980px] table-fixed border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 w-[116px] border-b border-r border-line bg-card px-3 py-2 text-left text-[12px] font-normal text-muted sm:w-[190px]">Package</th>
                {DAYS.map((d) => (
                  <th key={d} scope="col" className="sticky top-0 z-20 border-b border-line bg-card px-2 py-2 text-left text-[13px] font-medium">{d.slice(0, 3)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const mins = r.lines.reduce((n, l) => n + ((minutes(l.endTime) - minutes(l.startTime) + 1440) % 1440 || 1440), 0);
                return (
                  <tr key={r.id}>
                    <th scope="row" className="sticky left-0 z-10 border-b border-r border-line border-b-divider bg-card px-2 py-2 text-left align-top font-normal sm:px-3">
                      <Link scroll={false} prefetch={false} href={href(v, { rota: r.id })} className="block hover:text-accent">
                        <span className="line-clamp-2 text-[13px] font-medium">{r.package.name}</span>
                        <span className="block truncate text-[11.5px] text-muted">{r.name}</span>
                        <span className="block text-[11.5px] text-muted">{hoursLabel(mins)} a week</span>
                      </Link>
                    </th>
                    {DAYS.map((d, i) => (
                      <td key={d} className="group relative h-[56px] border-b border-r border-divider p-1 align-top last:border-r-0">
                        <div className="space-y-1">
                          {r.lines.filter((l) => l.weekday === i).map((l) => {
                            const name = l.carer ? fullName(l.carer) : "Left open";
                            return (
                              <Link
                                key={l.id}
                                scroll={false}
                                prefetch={false}
                                href={href(v, { rota: r.id, line: l.id })}
                                title={[`${l.startTime}–${l.endTime}`, name, l.jobRole?.name, clash.has(l.id) ? "clashes with another usual visit" : null].filter(Boolean).join(", ")}
                                className={cn("block overflow-hidden rounded-lg border px-2 py-1.5 leading-tight transition hover:shadow-md", clash.has(l.id) ? "border-bad/50 bg-bad-soft" : l.carer ? "border-transparent bg-accent-soft" : "border-dashed border-warn/60 bg-warn-soft", sp.line === l.id && "ring-2 ring-accent")}
                              >
                                <span className="block whitespace-nowrap text-[11px] text-muted">{l.startTime}–{l.endTime}</span>
                                <span className="mt-0.5 flex items-center gap-1.5">
                                  {l.carer ? <Avatar name={name} className="size-5 text-[8px]" /> : null}
                                  <span className={cn("truncate text-[12.5px] font-medium", l.carer ? "text-ink" : "text-warn")}>{name}</span>
                                </span>
                                {clash.has(l.id) ? <span className="block text-[11px] font-medium text-bad">Clash</span> : null}
                              </Link>
                            );
                          })}
                          <Link scroll={false} prefetch={false} href={href(v, { rota: r.id, weekday: String(i) })} aria-label={`Add a usual visit, ${r.package.name}, ${d}`} className={addClass(!r.lines.some((l) => l.weekday === i))}>
                            +
                          </Link>
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <Generate rotaId="all" week={0} submit="Make this week for all" />
        <Generate rotaId="all" week={1} submit="Make next week for all" />
      </div>
      <Details summary="New rota">
        <ActionForm action={createRotaAction} submit="Create rota">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Package">
              <select name="packageId" className={inputClass}>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Name">
              <input name="name" required className={inputClass} placeholder="e.g. Morning and evening visits" />
            </Field>
          </div>
        </ActionForm>
      </Details>

      {picked && line ? (
        <Drawer title={picked.package.name} sub={`Every ${DAYS[line.weekday]}, ${line.startTime}–${line.endTime}`} close={href(v)}>
          <p className="text-[14px]">{line.carer ? fullName(line.carer) : "Left open"}{line.jobRole ? ` · ${line.jobRole.name}` : ""}</p>
          {clash.has(line.id) ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">This carer has another usual visit at the same time.</p> : null}
          <p className="text-[13px] text-muted">Removing it stops it repeating. Shifts already made from it stay.</p>
          <form action={removeRotaLineAction}>
            <input type="hidden" name="lineId" value={line.id} />
            <button className="rounded-lg border border-line px-3.5 py-2 text-sm text-bad hover:border-bad">Remove from the repeating week</button>
          </form>
        </Drawer>
      ) : picked ? (
        <Drawer title={picked.package.name} sub={picked.name} close={href(v)}>
          <section className="space-y-3">
            <h3 className="text-[15px] font-medium">Add a usual visit</h3>
            <ActionForm key={`${picked.id}-${sp.weekday}`} action={addRotaLineAction} submit="Add">
              <input type="hidden" name="rotaId" value={picked.id} />
              <Field label="Day">
                <select name="weekday" defaultValue={weekday >= 0 && weekday < 7 ? weekday : 0} className={inputClass}>
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start">
                  <input name="startTime" type="time" required className={inputClass} />
                </Field>
                <Field label="End">
                  <input name="endTime" type="time" required className={inputClass} />
                </Field>
              </div>
              <Field label="Usual carer">
                <select name="carerId" className={inputClass}>
                  <option value="">Leave open</option>
                  {carers.map((c) => (
                    <option key={c.id} value={c.id}>{fullName(c)}</option>
                  ))}
                </select>
              </Field>
              <Field label="Role">
                <select name="jobRoleId" className={inputClass}>
                  <option value="">—</option>
                  {roles.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
              </Field>
            </ActionForm>
          </section>
          <section className="space-y-3">
            <h3 className="text-[15px] font-medium">Make shifts from this rota</h3>
            <div className="flex flex-wrap items-start gap-2">
              <Generate rotaId={picked.id} week={0} submit="This week" />
              <Generate rotaId={picked.id} week={1} submit="Next week" />
            </div>
          </section>
        </Drawer>
      ) : null}
    </div>
  );
}
