import Link from "next/link";

import { createPackage } from "@/app/(app)/workforce/actions";
import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  Card,
  Field,
  inputClass,
  linkClass,
  Page,
  PageHeader,
  Table,
  Tabs,
  Td,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import {
  PACKAGE_TYPES,
  PACKAGE_VIEWS,
  packageHref,
  packageType,
  packageTypeBySlug,
} from "@/lib/package-types";

export const metadata = { title: "Packages" };

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-[13px] ${on ? "border-ink bg-ink text-card" : "border-line bg-card text-muted hover:text-ink"}`;

export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; q?: string; ended?: string }>;
}) {
  const user = await requireOffice();
  const sp = await searchParams;
  const type = sp.type ? packageTypeBySlug(sp.type) : null;
  const q = sp.q?.trim() ?? "";
  const showEnded = sp.ended === "1";

  const where = {
    agencyId: user.agencyId,
    ...(showEnded ? {} : { active: true }),
    ...(type ? { kind: type.kind } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { postcode: { contains: q, mode: "insensitive" as const } },
            { fundingBody: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [packages, byKind] = await Promise.all([
    prisma.package.findMany({
      where,
      include: {
        team: { include: { carer: true }, orderBy: { primary: "desc" } },
        _count: {
          select: {
            members: { where: { endedOn: null } },
            shifts: { where: { status: "OPEN", startAt: { gt: new Date() } } },
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.package.groupBy({
      by: ["kind"],
      where: { agencyId: user.agencyId, active: true },
      _count: true,
    }),
  ]);
  const count = new Map(byKind.map((k) => [k.kind, k._count]));
  const total = byKind.reduce((n, k) => n + k._count, 0);
  const href = (slug: string | undefined, ended = showEnded) => {
    const p = new URLSearchParams();
    if (slug) p.set("type", slug);
    if (q) p.set("q", q);
    if (ended) p.set("ended", "1");
    const s = p.toString();
    return s ? `/packages?${s}` : "/packages";
  };

  return (
    <Page>
      <PageHeader
        eyebrow="PACKAGES"
        title="Packages"
        intro="Every Package your carers and coordinators work on, in one list. Its type (care home, domiciliary, hospice and more) decides what it holds. Logistics only, never care records."
      />
      <Tabs tabs={PACKAGE_VIEWS} active="/packages" />

      <div className="grid gap-4 md:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href(undefined)} className={chip(!type)}>
              All {total}
            </Link>
            {PACKAGE_TYPES.filter(
              (t) => count.get(t.kind) || type?.kind === t.kind,
            ).map((t) => (
              <Link
                key={t.kind}
                href={href(t.slug)}
                className={chip(type?.kind === t.kind)}
              >
                {t.plural} {count.get(t.kind) ?? 0}
              </Link>
            ))}
            <form
              className="ml-auto flex items-center gap-2"
              action="/packages"
            >
              {type ? (
                <input type="hidden" name="type" value={type.slug} />
              ) : null}
              {showEnded ? (
                <input type="hidden" name="ended" value="1" />
              ) : null}
              <input
                name="q"
                defaultValue={q}
                placeholder="Name, postcode or funder"
                className={`${inputClass} w-56`}
              />
            </form>
          </div>

          <Table
            head={["Package", "Type", "People", "Team", "Open shifts"]}
            empty={
              q || type
                ? "No Packages match."
                : "No Packages yet. Add one to start."
            }
          >
            {packages.map((p) => {
              const t = packageType(p.kind);
              return (
                <tr key={p.id}>
                  <Td>
                    <Link href={packageHref(p)} className={linkClass}>
                      {p.name}
                    </Link>
                    <span className="block text-xs text-muted">
                      {[p.postcode, p.fundingBody, p.active ? null : "Ended"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={t.homeVisit ? "muted" : "info"} raw>
                      {t.label}
                    </Badge>
                  </Td>
                  <Td>
                    {t.members ? (
                      `${p._count.members} ${p._count.members === 1 ? t.members.singular.toLowerCase() : t.members.plural.toLowerCase()}`
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td>
                    {p.team.length === 0 ? (
                      <span className="text-muted">No one yet</span>
                    ) : (
                      p.team.map((m) => fullName(m.carer)).join(", ")
                    )}
                  </Td>
                  <Td>
                    {p._count.shifts ? (
                      <Badge tone="warn">{p._count.shifts} OPEN</Badge>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
          <p className="text-[13px] text-muted">
            <Link href={href(type?.slug, !showEnded)} className={linkClass}>
              {showEnded ? "Hide ended Packages" : "Show ended Packages too"}
            </Link>
          </p>
        </div>

        <Card className="h-fit">
          <p className="mb-3 text-[13px] text-accent">New Package</p>
          <ActionForm action={createPackage} submit="Add Package">
            <Field label="Type">
              <select
                name="kind"
                defaultValue={type?.kind ?? "CARE_RECEIVER"}
                className={inputClass}
              >
                {PACKAGE_TYPES.map((t) => (
                  <option key={t.kind} value={t.kind}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Short name">
              <input
                name="name"
                required
                maxLength={60}
                placeholder={type?.nameHint ?? "e.g. Mrs A. or Oakwood House"}
                className={inputClass}
              />
            </Field>
            <Field label="Address">
              <input name="address" maxLength={200} className={inputClass} />
            </Field>
            <Field label="Postcode">
              <input name="postcode" maxLength={10} className={inputClass} />
            </Field>
            <Field label="Funding body">
              <input
                name="fundingBody"
                maxLength={80}
                placeholder="e.g. City council or self-funded"
                className={inputClass}
              />
            </Field>
            <Field label="Hourly rate (£)">
              <input
                name="hourlyRate"
                inputMode="decimal"
                className={inputClass}
              />
            </Field>
            <Field label="Access instructions (home visits)">
              <input
                name="accessInstructions"
                maxLength={300}
                placeholder="Key safe, door, parking"
                className={inputClass}
              />
            </Field>
          </ActionForm>
          <p className="mt-3 text-xs text-muted">
            Logistics only: no health details, needs or medication.
          </p>
        </Card>
      </div>
    </Page>
  );
}
