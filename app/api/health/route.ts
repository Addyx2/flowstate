import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 200 when Flowstate and its database answer, 503 otherwise. For uptime checks. */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ service: "flowstate", status: "ok", time: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ service: "flowstate", status: "database unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
