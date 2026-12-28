"use server";

import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { checkoutUrl } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { NOT_IN_DEMO } from "@/lib/demo/is";
import { absoluteUrl } from "@/lib/url";

export interface BillingState {
  error?: string;
}

/** Opens Stripe Checkout for a plan or a top-up. */
export async function openCheckout(_prev: BillingState, form: FormData): Promise<BillingState> {
  const me = await requireAdmin();
  if (me.agency.demoForId) return { error: NOT_IN_DEMO };
  const plan = String(form.get("plan") ?? "");
  const pack = String(form.get("pack") ?? "");
  if (!plan && !pack) return { error: "Choose a plan or an amount." };
  const agency = await prisma.agency.findUniqueOrThrow({ where: { id: me.agencyId }, select: { id: true, name: true } });
  const result = await checkoutUrl(agency, plan ? { plan } : { pack }, await absoluteUrl("/account/credits"), me.email);
  if ("error" in result) return { error: result.error };
  await recordAudit(me, { action: "agency.billing", summary: plan ? `Opened payment for the plan ${plan}` : `Opened payment for a credit top-up (${pack})` });
  redirect(result.url);
}
