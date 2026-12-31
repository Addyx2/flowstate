import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { refreshBankHolidays } from "@/lib/integrations/bank-holidays";
import { cleanUp } from "@/lib/retention";

export const dynamic = "force-dynamic";

/**
 * The daily job (Vercel Cron, vercel.json): deletes records past their limit
 * (lib/retention.ts, D106), then refreshes the GOV.UK bank holidays.
 * With CRON_SECRET set, only Vercel Cron may call it. Without one, anyone may,
 * but it fetches at most once an hour: it only reads a public
 * calendar and deletes what is due to go anyway.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  } else {
    const latest = await prisma.bankHoliday.findFirst({ orderBy: { fetchedAt: "desc" }, select: { fetchedAt: true } });
    if (latest && Date.now() - latest.fetchedAt.getTime() < 3_600_000) return NextResponse.json({ ok: true, skipped: "fetched within the hour" });
  }
  // One failing doesn't stop the other; either makes the job show as failed.
  const cleaned = await cleanUp().then(
    () => true,
    (error) => {
      console.error("clean-up failed", error);
      return false;
    },
  );
  const result = await refreshBankHolidays();
  return NextResponse.json({ ...result, cleaned }, { status: !cleaned ? 500 : result.ok ? 200 : 502 });
}
