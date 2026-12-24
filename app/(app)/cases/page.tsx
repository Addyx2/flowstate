import Link from "next/link";

import {
  Badge,
  buttonClass,
  cn,
  Page,
  PageHeader,
  Table,
  Tabs,
  Td,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import {
  CATEGORY,
  caseInclude,
  caseRef,
  SEVERITY,
  STAGE,
  STAGES,
} from "@/lib/cases";
import { prisma } from "@/lib/db";
import { ago, fullName } from "@/lib/format";

export const metadata = { title: "Cases" };
export const dynamic = "force-dynamic";

const SEVERITY_TONE = { LOW: "muted", MEDIUM: "warn", HIGH: "bad" } as const;

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const user = await requireOffice();
  const show =
    (await searchParams).show === "resolved"
      ? "resolved"
      : (await searchParams).show === "mine"
        ? "mine"
        : "open";
  const where = {
    agencyId: user.agencyId,
    ...(show === "resolved"
      ? { stage: "RESOLVED" as const }
      : { stage: { not: "RESOLVED" as const } }),
    ...(show === "mine" ? { ownerId: user.id } : {}),
  };
  const [cases, counts, mine] = await Promise.all([
    prisma.incident.findMany({
      where,
      include: { ...caseInclude, steps: { select: { doneAt: true } } },
      orderBy:
        show === "resolved"
          ? [{ resolvedAt: "desc" }]
          : [{ severity: "desc" }, { occurredAt: "asc" }],
      take: 200,
    }),
    prisma.incident.groupBy({
      by: ["stage"],
      where: { agencyId: user.agencyId },
      _count: true,
    }),
    prisma.incident.count({
      where: {
        agencyId: user.agencyId,
        ownerId: user.id,
        stage: { not: "RESOLVED" },
      },
    }),
  ]);
  const count = (s: string) => counts.find((c) => c.stage === s)?._count ?? 0;
  const open = STAGES.filter((s) => s !== "RESOLVED").reduce(
    (n, s) => n + count(s),
    0,
  );

  return (
    <Page>
      <PageHeader
        eyebrow="FLOWSTATE // CASES"
        title="Cases"
        intro="Incidents to follow through, from a missed visit to a medication error: who reported it, who owns it, the steps and the outcome. Clinical and medication details stay in your care-records system; a case holds its reference."
        actions={
          <Link href="/cases/new" className={buttonClass}>
            Report a case
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STAGES.map((s) => (
          <div
            key={s}
            className="rounded-2xl border border-line bg-card px-4 py-3"
          >
            <p
              className={cn(
                "font-serif text-[26px] leading-none",
                s === "REPORTED" && count(s) ? "text-bad" : "text-ink",
              )}
            >
              {count(s)}
            </p>
            <p className="mt-1 text-[12px] text-muted">
              {STAGE[s].label.toLowerCase()}
            </p>
          </div>
        ))}
      </div>

      <Tabs
        active={`/cases${show === "open" ? "" : `?show=${show}`}`}
        tabs={[
          { href: "/cases", label: "Open", count: open },
          { href: "/cases?show=mine", label: "Yours", count: mine },
          {
            href: "/cases?show=resolved",
            label: "Resolved",
            count: count("RESOLVED"),
          },
        ]}
      />

      <Table
        head={[
          "Case",
          "Severity",
          "Stage",
          "Who and where",
          "Owner",
          "Steps",
          show === "resolved" ? "Resolved" : "Reported",
        ]}
        empty={
          show === "resolved"
            ? "Nothing resolved yet."
            : "No open cases. Report one when something needs following through."
        }
      >
        {cases.map((c) => {
          const done = c.steps.filter((s) => s.doneAt).length;
          return (
            <tr key={c.id}>
              <Td>
                <Link
                  href={`/cases/${c.id}`}
                  className="text-ink hover:underline"
                >
                  <span className="text-faint">{caseRef(c.number)}</span>{" "}
                  {c.title}
                </Link>
                <p className="text-[12px] text-muted">
                  {CATEGORY[c.category].label}
                </p>
              </Td>
              <Td>
                <Badge tone={SEVERITY_TONE[c.severity]}>
                  {SEVERITY[c.severity]}
                </Badge>
              </Td>
              <Td>{STAGE[c.stage].label}</Td>
              <Td className="text-[13px] text-muted">
                {[c.package?.name, c.carer ? fullName(c.carer) : null]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </Td>
              <Td className="text-[13px]">{c.owner?.name ?? "—"}</Td>
              <Td
                className={cn(
                  "text-[13px]",
                  done === c.steps.length ? "text-ok" : "text-muted",
                )}
              >
                {done}/{c.steps.length}
              </Td>
              <Td className="text-[13px] text-muted">
                {ago(c.resolvedAt ?? c.createdAt)}
              </Td>
            </tr>
          );
        })}
      </Table>
    </Page>
  );
}
