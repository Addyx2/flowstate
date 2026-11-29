import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { areaWhere, auditCsv, isAuditArea } from "@/lib/audit-format";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const LIMIT = 10_000;

/** GET ?area=…: the organisation's audit trail as CSV (admins only). The export is itself recorded. */
export async function GET(request: Request) {
  const admin = await requireAdmin();
  const areaParam = new URL(request.url).searchParams.get("area");
  const area = isAuditArea(areaParam) ? areaParam : null;
  const events = await prisma.auditEvent.findMany({
    where: { agencyId: admin.agencyId, ...areaWhere(area) },
    orderBy: { createdAt: "desc" },
    take: LIMIT,
  });
  await recordAudit(admin, { action: "settings.audit_export", summary: `Exported ${events.length} audit events${area ? ` (${area})` : ""}` });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(auditCsv(events), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="flowstate-audit-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
