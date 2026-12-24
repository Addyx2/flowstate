import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { invoiceCsv } from "@/lib/invoices";

export const dynamic = "force-dynamic";

/** One invoice's lines as CSV, for the organisation's accounts. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireAdmin();
  const inv = await prisma.invoice.findFirst({
    where: { id: (await params).id, agencyId: user.agencyId },
    include: { package: true, lines: { orderBy: { startAt: "asc" } } },
  });
  if (!inv) return new Response("Not found", { status: 404 });
  return new Response(invoiceCsv(inv), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${inv.number}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
