import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { carersCsv, payPeriod, visitsCsv } from "@/lib/payroll";

import { period } from "../period";

export const dynamic = "force-dynamic";

/** GET ?from=&to=&kind=carers|visits: the pay period's hours as CSV. The export is recorded. */
export async function GET(request: Request) {
  const user = await requireAdmin();
  const q = new URL(request.url).searchParams;
  const p = period({
    from: q.get("from") ?? undefined,
    to: q.get("to") ?? undefined,
  });
  if (!p.valid)
    return new Response("Choose a period of up to three months", {
      status: 400,
    });
  const data = await payPeriod(user.agencyId, p.from, p.to);
  const kind = q.get("kind") === "visits" ? "visits" : "carers";
  const csv =
    kind === "visits"
      ? visitsCsv(data.visits, data.names, data.bankHolidays)
      : carersCsv(data.rows, p.from, p.to);
  await recordAudit(user, {
    action: "payroll.export",
    summary: `Exported payroll hours (${kind}) for ${p.fromText} to ${p.toText}: ${data.rows.length} carers, ${data.visits.length} visits`,
  });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payroll-${kind}-${p.fromText}-to-${p.toText}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
