import { NextResponse } from "next/server";

import { runDue, schedulerConfigured } from "@/lib/associate";
import { reportAllCarers } from "@/lib/billing";
import { offerCoverPlans } from "@/lib/cover";
import { pruneDecisions } from "@/lib/decisions";
import { tickCampaigns } from "@/lib/pushbots";
import { pruneUndo } from "@/lib/undo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs due Associate routines, checks watches (D34) and moves Pushbots'
 * shift offers on to their next wave (D36). Once a day per organisation it
 * also reports active carers to Aultrum ID for billing (D77). Called every 15
 * minutes by Vercel Cron (vercel.json, D99), which sends `Authorization: Bearer
 * $CRON_SECRET`. Refused without a secret of 16+ characters: routines use
 * Assist, which costs money to run.
 */
export async function GET(request: Request) {
  if (!schedulerConfigured()) return NextResponse.json({ error: "CRON_SECRET isn't set (16+ characters)" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const pushbots = await tickCampaigns();
  await pruneDecisions();
  await pruneUndo();
  await offerCoverPlans();
  const due = await runDue({ limit: 5, budgetMs: 35_000 });
  return NextResponse.json({ ...due, pushbots, carers: await reportAllCarers() });
}
