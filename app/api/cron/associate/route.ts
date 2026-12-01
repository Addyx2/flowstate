import { NextResponse } from "next/server";

import { runDue, schedulerConfigured } from "@/lib/associate";
import { tickCampaigns } from "@/lib/pushbots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs due Associate routines, checks watches (D34) and moves Pushbots'
 * shift offers on to their next wave (D36). Called every 15
 * minutes by .github/workflows/associate.yml with `Authorization: Bearer
 * $CRON_SECRET`. Refused without a secret of 16+ characters: routines use
 * Assist, which costs money to run.
 */
export async function GET(request: Request) {
  if (!schedulerConfigured()) return NextResponse.json({ error: "CRON_SECRET isn't set (16+ characters)" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const pushbots = await tickCampaigns();
  return NextResponse.json({ ...(await runDue({ limit: 5, budgetMs: 35_000 })), pushbots });
}
