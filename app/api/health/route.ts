import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/**
 * For uptime checks. Plain: 200 when Flowstate answers, without touching the
 * database, so frequent checks don't keep Neon awake (it sleeps when idle and
 * is billed for the time it's awake). With ?db=1: also checks the database
 * (the uptime workflow does this once an hour); 503 if it doesn't answer.
 */
export async function GET(request: Request) {
  const withDb = new URL(request.url).searchParams.get("db") === "1";
  if (!withDb) return Response.json({ service: "flowstate", status: "ok", time: new Date().toISOString() }, { headers });
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ service: "flowstate", status: "ok", database: "ok", time: new Date().toISOString() }, { headers });
  } catch {
    return Response.json({ service: "flowstate", status: "database unavailable" }, { status: 503, headers });
  }
}
