"use server";

import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { packageLabel } from "@/lib/package-types";

export interface SearchResult {
  kind: "Carer" | "Package" | "Key person";
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

const STATUS: Record<string, string> = { ONBOARDING: "Onboarding", ACTIVE: "Active", INACTIVE: "Inactive" };

/** Records matching what's typed in the command palette, within the user's organisation. */
export async function searchAction(query: string): Promise<SearchResult[]> {
  const user = await requireOffice();
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const words = q.split(/\s+/).slice(0, 3);
  const contains = (v: string) => ({ contains: v, mode: "insensitive" as const });

  const [carers, packages, keyPersons] = await Promise.all([
    prisma.carer.findMany({
      where: { agencyId: user.agencyId, AND: words.map((w) => ({ OR: [{ firstName: contains(w) }, { lastName: contains(w) }, { email: contains(w) }] })) },
      orderBy: [{ status: "asc" }, { firstName: "asc" }],
      take: 6,
    }),
    prisma.package.findMany({
      where: { agencyId: user.agencyId, OR: [{ name: contains(q) }, { postcode: contains(q) }] },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      take: 6,
    }),
    prisma.keyPerson.findMany({
      where: { package: { agencyId: user.agencyId }, name: contains(q) },
      include: { package: true },
      take: 4,
    }),
  ]);

  return [
    ...carers.map((c) => ({
      kind: "Carer" as const,
      id: c.id,
      title: `${c.firstName} ${c.lastName}`,
      subtitle: [c.jobTitle, STATUS[c.status]].filter(Boolean).join(" · "),
      href: c.status === "ONBOARDING" ? "/workforce/onboarding" : `/shifts/manage?carer=${c.id}`,
    })),
    ...packages.map((p) => ({
      kind: "Package" as const,
      id: p.id,
      title: p.name,
      subtitle: [packageLabel(p.kind), p.postcode, p.active ? null : "Ended"].filter(Boolean).join(" · "),
      href: `/workforce/teams/${p.id}`,
    })),
    ...keyPersons.map((k) => ({
      kind: "Key person" as const,
      id: k.id,
      title: k.name,
      subtitle: `${k.relationship ? `${k.relationship} · ` : ""}${k.package.name}`,
      href: `/workforce/teams/${k.packageId}`,
    })),
  ];
}
