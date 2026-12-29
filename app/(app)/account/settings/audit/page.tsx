import Link from "next/link";

import { Badge, cn, ghostButtonClass, linkClass, Page, PageHeader, Table, Tabs, Td } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { areaOf, areaWhere, AUDIT_AREAS, isAuditArea, isSensitive } from "@/lib/audit-format";
import { prisma } from "@/lib/db";

import { SETTINGS_TABS } from "../tabs";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const PATH = "/account/settings/audit";
const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ area?: string; page?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const area = isAuditArea(params.area) ? params.area : null;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const where = { agencyId: admin.agencyId, ...areaWhere(area) };

  const [events, total] = await Promise.all([
    prisma.auditEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.auditEvent.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const href = (next: { area?: string | null; page?: number }) => {
    const q = new URLSearchParams();
    const a = next.area === undefined ? area : next.area;
    if (a) q.set("area", a);
    if (next.page && next.page > 1) q.set("page", String(next.page));
    const s = q.toString();
    return s ? `${PATH}?${s}` : PATH;
  };

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // SETTINGS"
        title="Audit log"
        intro="Everything changed in your organisation, by whom and when: sign-ins, people and roles, carers, shifts, links, imports and what Assist did after someone confirmed. Nothing here can be edited or deleted."
        actions={
          <a href={`${PATH}/export${area ? `?area=${area}` : ""}`} className={ghostButtonClass}>
            Export CSV
          </a>
        }
      />
      <Tabs tabs={SETTINGS_TABS} active="/account/settings/audit" />

      <div className="mb-4 flex flex-wrap gap-1.5" role="navigation" aria-label="Filter by area">
        {[{ key: null, label: "All" }, ...AUDIT_AREAS].map((a) => (
          <Link
            key={a.key ?? "all"}
            href={href({ area: a.key, page: 1 })}
            aria-current={area === a.key ? "page" : undefined}
            className={cn("rounded-full px-3 py-1 text-[13px] transition", area === a.key ? "bg-ink text-white" : "bg-subtle text-muted hover:text-ink")}
          >
            {a.label}
          </Link>
        ))}
      </div>

      <Table head={["When", "Who", "Area", "What happened", "IP"]} empty={area ? "Nothing recorded in this area yet." : "Nothing recorded yet."}>
        {events.map((e) => (
          <tr key={e.id}>
            <Td className="whitespace-nowrap text-[13px] text-muted">{when.format(e.createdAt)}</Td>
            <Td className="max-w-[16rem] truncate text-[13px]">{e.actorEmail ?? "System"}</Td>
            <Td>
              <Badge tone={isSensitive(e.action) ? "warn" : "muted"} raw>
                {areaOf(e.action)}
              </Badge>
            </Td>
            <Td className="min-w-[16rem] text-[14px]">{e.summary}</Td>
            <Td className="whitespace-nowrap font-mono text-[11px] text-faint">{e.ip ?? "—"}</Td>
          </tr>
        ))}
      </Table>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
        <span>
          {total === 0 ? "No events" : `${total} event${total === 1 ? "" : "s"}`}
          {pages > 1 ? ` · page ${page} of ${pages}` : ""} · highlighted: changes to who can sign in and how
        </span>
        {pages > 1 ? (
          <div className="flex gap-4">
            {page > 1 ? (
              <Link href={href({ page: page - 1 })} className={linkClass}>
                ← Newer
              </Link>
            ) : null}
            {page < pages ? (
              <Link href={href({ page: page + 1 })} className={linkClass}>
                Older →
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </Page>
  );
}
