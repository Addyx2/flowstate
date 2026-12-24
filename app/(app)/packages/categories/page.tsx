import Link from "next/link";

import { Card, Page, PageHeader, Tabs } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PACKAGE_TYPES, PACKAGE_VIEWS } from "@/lib/package-types";

export const metadata = { title: "Packages by category" };

export default async function PackagesPage() {
  const user = await requireOffice();
  const [byKind, members] = await Promise.all([
    prisma.package.groupBy({
      by: ["kind"],
      where: { agencyId: user.agencyId, active: true },
      _count: true,
    }),
    prisma.packageMember.groupBy({
      by: ["packageId"],
      where: { agencyId: user.agencyId, endedOn: null },
      _count: true,
    }),
  ]);
  const count = new Map(byKind.map((k) => [k.kind, k._count]));
  const memberPackages = await prisma.package.findMany({
    where: { id: { in: members.map((m) => m.packageId) } },
    select: { id: true, kind: true },
  });
  const membersByKind = new Map<string, number>();
  for (const m of members) {
    const kind = memberPackages.find((p) => p.id === m.packageId)?.kind;
    if (kind)
      membersByKind.set(kind, (membersByKind.get(kind) ?? 0) + m._count);
  }

  return (
    <Page>
      <PageHeader
        eyebrow="PACKAGES"
        title="Packages"
        intro="The same Packages, grouped by type: care homes and their residents, hospices and their patients, care at home, companionship and more. Logistics only, never care records."
      />
      <Tabs tabs={PACKAGE_VIEWS} active="/packages/categories" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PACKAGE_TYPES.map((t) => {
          const n = count.get(t.kind) ?? 0;
          const people = membersByKind.get(t.kind) ?? 0;
          return (
            <Link
              key={t.kind}
              href={`/packages?type=${t.slug}`}
              className="block"
            >
              <Card className="h-full transition hover:border-faint">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-serif text-[24px] text-ink">{t.plural}</p>
                  <span className="font-serif text-[28px] text-ink">{n}</span>
                </div>
                <p className="mt-2 text-[14px] text-muted">{t.intro}</p>
                {t.members ? (
                  <p className="mt-3 text-[13px] text-accent">
                    {people}{" "}
                    {people === 1
                      ? t.members.singular.toLowerCase()
                      : t.members.plural.toLowerCase()}
                  </p>
                ) : null}
              </Card>
            </Link>
          );
        })}
      </div>
    </Page>
  );
}
