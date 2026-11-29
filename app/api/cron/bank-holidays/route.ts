import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { refreshBankHolidays } from "@/lib/integrations/bank-holidays";

export const dynamic = "force-dynamic";

/**
 * Daily refresh of the GOV.UK bank holidays (Vercel Cron, vercel.json).
 * With CRON_SECRET set, only Vercel Cron may call it. Without one, anyone may,
 * but it fetches at most once an hour: it only reads a public calendar.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  } else {
    const latest = await prisma.bankHoliday.findFirst({ orderBy: { fetchedAt: "desc" }, select: { fetchedAt: true } });
    if (latest && Date.now() - latest.fetchedAt.getTime() < 3_600_000) return NextResponse.json({ ok: true, skipped: "fetched within the hour" });
  }
  const result = await refreshBankHolidays();
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
