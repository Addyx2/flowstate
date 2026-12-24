import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import {
  Card,
  Field,
  inputClass,
  linkClass,
  Page,
  PageHeader,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { CATEGORY, SEVERITY } from "@/lib/cases";
import { prisma } from "@/lib/db";
import { fmtRange, fullName } from "@/lib/format";

import { reportCase } from "../actions";

export const metadata = { title: "Report a case" };
export const dynamic = "force-dynamic";

const CATEGORIES = Object.keys(CATEGORY) as (keyof typeof CATEGORY)[];

export default async function NewCasePage({
  searchParams,
}: {
  searchParams: Promise<{
    shift?: string;
    carer?: string;
    package?: string;
    category?: string;
  }>;
}) {
  const user = await requireOffice();
  const q = await searchParams;
  const [shift, carers, packages, people] = await Promise.all([
    q.shift
      ? prisma.shift.findFirst({
          where: { id: q.shift, agencyId: user.agencyId },
          include: { package: true, carer: true },
        })
      : null,
    prisma.carer.findMany({
      where: { agencyId: user.agencyId, status: { not: "INACTIVE" } },
      orderBy: { firstName: "asc" },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.package.findMany({
      where: { agencyId: user.agencyId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.user.findMany({
      where: { agencyId: user.agencyId, deactivatedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  const category = CATEGORIES.includes(q.category as never)
    ? q.category
    : shift
      ? "ATTENDANCE"
      : "ATTENDANCE";

  return (
    <Page>
      <PageHeader
        eyebrow="CASES // REPORT"
        title="Report a case"
        intro="Say what happened and who it involves. Flowstate adds the usual steps for this kind of case; you can change them. Anyone in danger: ring 999 first."
      />
      <Card className="max-w-3xl">
        <ActionForm action={reportCase} submit="Report case">
          <fieldset>
            <legend className="mb-2 text-[13px] text-muted">
              What kind of case?
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORIES.map((c) => (
                <label
                  key={c}
                  className="flex cursor-pointer gap-2.5 rounded-xl border border-line p-3 has-[:checked]:border-ink has-[:checked]:bg-subtle"
                >
                  <input
                    type="radio"
                    name="category"
                    value={c}
                    defaultChecked={c === category}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-[14px] text-ink">
                      {CATEGORY[c].label}
                    </span>
                    <span className="block text-[12px] text-muted">
                      {CATEGORY[c].hint}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
            <Field label="Title">
              <input
                name="title"
                required
                maxLength={120}
                placeholder={
                  shift
                    ? `Visit not checked in, ${shift.package.name}`
                    : "e.g. Visit not checked in, Mr D."
                }
                className={inputClass}
              />
            </Field>
            <Field label="Severity">
              <select
                name="severity"
                defaultValue="MEDIUM"
                className={inputClass}
              >
                {Object.entries(SEVERITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="What happened (people, times and places only)">
            <textarea
              name="summary"
              rows={4}
              maxLength={2000}
              className={inputClass}
              placeholder="e.g. The 08:00 visit wasn't checked in. Office rang the carer at 08:20; car broke down."
            />
          </Field>
          <p className="-mt-1 text-[12px] text-warn">
            No clinical or medication details here: Flowstate holds no care
            records. Record those in your care-records system and add its
            reference below.
          </p>

          {shift ? (
            <div className="rounded-xl border border-line bg-subtle px-3 py-2 text-[13px]">
              <input type="hidden" name="shiftId" value={shift.id} />
              Visit: {fmtRange(shift.startAt, shift.endAt)} ·{" "}
              {shift.package.name}
              {shift.carer ? ` · ${fullName(shift.carer)}` : ""}{" "}
              <Link href="/cases/new" className={linkClass}>
                Not this visit
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Package (optional)">
                <select
                  name="packageId"
                  defaultValue={q.package ?? ""}
                  className={inputClass}
                >
                  <option value="">None</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Carer (optional)">
                <select
                  name="carerId"
                  defaultValue={q.carer ?? ""}
                  className={inputClass}
                >
                  <option value="">None</option>
                  {carers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fullName(c)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="When it happened">
              <input
                type="datetime-local"
                name="occurredAt"
                className={inputClass}
              />
            </Field>
            <Field label="Owner">
              <select
                name="ownerId"
                defaultValue={user.id}
                className={inputClass}
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Care-records reference (optional)">
              <input
                name="careRecordRef"
                maxLength={120}
                placeholder="e.g. incident 4471"
                className={inputClass}
              />
            </Field>
          </div>
        </ActionForm>
      </Card>
    </Page>
  );
}
