import Link from "next/link";
import { notFound } from "next/navigation";

import { createPackage } from "@/app/(app)/workforce/actions";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Field, inputClass, linkClass, Page, PageHeader, Table, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import { packageHref, packageTypeBySlug } from "@/lib/package-types";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  return { title: packageTypeBySlug((await params).type)?.plural ?? "Packages" };
}

export default async function PackageTypePage({ params }: { params: Promise<{ type: string }> }) {
  const user = await requireOffice();
  const type = packageTypeBySlug((await params).type);
  if (!type) notFound();

  const packages = await prisma.package.findMany({
    where: { agencyId: user.agencyId, kind: type.kind, active: true },
    include: {
      team: { include: { carer: true }, orderBy: { primary: "desc" } },
      _count: { select: { members: { where: { endedOn: null } }, shifts: { where: { status: "OPEN", startAt: { gt: new Date() } } } } },
    },
    orderBy: { name: "asc" },
  });

  const head = ["Name", ...(type.members ? [type.members.plural] : []), "Team", "Open shifts"];

  return (
    <Page>
      <PageHeader eyebrow={`PACKAGES // ${type.plural.toUpperCase()}`} title={type.plural} intro={type.intro} />
      <div className="grid gap-4 md:grid-cols-[1fr_320px]">
        <Table head={head} empty={`No ${type.plural.toLowerCase()} yet. Add one to start.`}>
          {packages.map((p) => (
            <tr key={p.id}>
              <Td>
                <Link href={packageHref(p)} className={linkClass}>
                  {p.name}
                </Link>
                <span className="block text-xs text-muted">{[p.postcode, p.fundingBody].filter(Boolean).join(" · ")}</span>
              </Td>
              {type.members ? <Td>{p._count.members || <span className="text-muted">None yet</span>}</Td> : null}
              <Td>{p.team.length === 0 ? <span className="text-muted">No one yet</span> : p.team.map((m) => fullName(m.carer)).join(", ")}</Td>
              <Td>{p._count.shifts ? <Badge tone="warn">{p._count.shifts} OPEN</Badge> : <span className="text-muted">—</span>}</Td>
            </tr>
          ))}
        </Table>

        <Card className="h-fit">
          <p className="mb-3 text-[13px] text-accent">New {type.label.toLowerCase()}</p>
          <ActionForm action={createPackage} submit={`Add ${type.label.toLowerCase()}`}>
            <input type="hidden" name="kind" value={type.kind} />
            <Field label="Short name">
              <input name="name" required maxLength={60} placeholder={type.nameHint} className={inputClass} />
            </Field>
            <Field label="Address">
              <input name="address" maxLength={200} className={inputClass} />
            </Field>
            <Field label="Postcode">
              <input name="postcode" maxLength={10} className={inputClass} />
            </Field>
            <Field label="Funding body">
              <input name="fundingBody" maxLength={80} placeholder="e.g. City council or self-funded" className={inputClass} />
            </Field>
            <Field label="Hourly rate (£)">
              <input name="hourlyRate" inputMode="decimal" className={inputClass} />
            </Field>
            {type.homeVisit ? (
              <Field label="Access instructions">
                <input name="accessInstructions" maxLength={300} placeholder="Key safe, door, parking" className={inputClass} />
              </Field>
            ) : null}
          </ActionForm>
          <p className="mt-3 text-xs text-muted">Logistics only: no health details, needs or medication.</p>
        </Card>
      </div>
    </Page>
  );
}
