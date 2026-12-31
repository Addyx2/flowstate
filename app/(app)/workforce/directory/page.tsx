import Link from "next/link";

import { Badge, linkClass, Page, PageHeader, Table, Tabs, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { bestCheck, expiryState, STATUTORY } from "@/lib/checks";
import { visibleCases } from "@/lib/carer-profile";
import { prisma } from "@/lib/db";
import { fullName } from "@/lib/format";
import { ROLE_LABELS, type AppRole } from "@/lib/permissions";

export const metadata = { title: "Directory" };

const TABS = ["carers", "coordinators"] as const;
type Tab = (typeof TABS)[number];

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireOffice();
  const tab: Tab = (TABS as readonly string[]).includes((await searchParams).tab ?? "") ? ((await searchParams).tab as Tab) : "carers";
  const a = user.agencyId;

  const [carers, users] = await Promise.all([
    prisma.carer.findMany({
      where: { agencyId: a },
      include: { checks: true, _count: { select: { teams: true, cases: { where: { status: "OPEN", ...visibleCases(user) } } } } },
      orderBy: { firstName: "asc" },
    }),
    prisma.user.findMany({ where: { agencyId: a, role: { not: "CARER" } }, orderBy: { name: "asc" } }),
  ]);

  const tabs = [
    { href: "/workforce/directory?tab=carers", label: "Carers", count: carers.length },
    { href: "/workforce/directory?tab=coordinators", label: "Coordinators", count: users.length },
  ];

  return (
    <Page>
      <PageHeader eyebrow="WORKFORCE // DIRECTORY" title="Directory" intro="Your carers and coordinators. Open a carer for their full profile: Packages, training, cases, comments and next shifts with readiness." />
      <Tabs tabs={tabs} active={`/workforce/directory?tab=${tab}`} />

      {tab === "carers" ? (
        <Table head={["Carer", "Role", "Status", "Checks", "Packages", "Open cases", "Carer app"]}>
          {carers.map((c) => {
            const missing = STATUTORY.filter((s) => {
              const state = expiryState(bestCheck(c.checks, s.kind));
              return state === "MISSING" || state === "EXPIRED";
            });
            return (
              <tr key={c.id}>
                <Td>
                  <Link href={`/workforce/directory/${c.id}`} className={linkClass}>
                    {fullName(c)}
                  </Link>
                  <span className="block text-caption text-muted">{[c.email, c.phone, c.postcode].filter(Boolean).join(" · ")}</span>
                </Td>
                <Td>{c.jobTitle ?? "—"}</Td>
                <Td>
                  <Badge tone={c.status === "ACTIVE" ? "ok" : c.status === "ONBOARDING" ? "info" : "muted"}>{c.status}</Badge>
                </Td>
                <Td>{missing.length ? <Badge tone="bad" raw>{`${missing.map((m) => m.label).join(", ")} missing`}</Badge> : <Badge tone="ok">CLEAR</Badge>}</Td>
                <Td>{c._count.teams || <span className="text-muted">—</span>}</Td>
                <Td>{c._count.cases ? <Badge tone="warn" raw>{`${c._count.cases} open`}</Badge> : <span className="text-muted">—</span>}</Td>
                <Td>{c.aultrumSub ? <Badge tone="ok">CONNECTED</Badge> : <Badge>NOT YET</Badge>}</Td>
              </tr>
            );
          })}
        </Table>
      ) : null}

      {tab === "coordinators" ? (
        <Table head={["Name", "Email", "Role", "Aultrum ID"]}>
          {users.map((u) => (
            <tr key={u.id}>
              <Td>{u.name}</Td>
              <Td>{u.email}</Td>
              <Td>{ROLE_LABELS[u.role as AppRole]}</Td>
              <Td>{u.aultrumSub ? <Badge tone="ok">LINKED</Badge> : <Badge>NOT LINKED</Badge>}</Td>
            </tr>
          ))}
        </Table>
      ) : null}

    </Page>
  );
}
