"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { isSlot } from "@/lib/bids";
import { prisma } from "@/lib/db";
import { geocodeArea } from "@/lib/geo";
import { ukDate } from "@/lib/invoices";

const PATH = "/office/bids";

const schema = z.object({
  reference: z.string().trim().min(1, "Add their reference").max(40),
  source: z.string().trim().min(2, "Who sent it?").max(80),
  postcode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z]{1,2}\d[A-Z\d]?( ?\d[A-Z]{2})?$/,
      "Use a postcode or its area, like S10 or S10 3JJ",
    ),
  minutesPerVisit: z.coerce
    .number()
    .int()
    .min(15, "At least 15 minutes")
    .max(240),
  carersPerVisit: z.coerce.number().int().min(1).max(2),
  startDate: z.string(),
  fundingBody: z.string().trim().max(80).optional(),
});

export async function addReferral(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const slots = formData.getAll("slots").map(String).filter(isSlot);
  if (!slots.length) return { error: "Tick the visits it needs each day." };
  const startDate = ukDate(parsed.data.startDate);
  if (!startDate) return { error: "Choose the start date." };
  const where = await geocodeArea(parsed.data.postcode);
  const r = await prisma.referral.create({
    data: {
      ...parsed.data,
      fundingBody: parsed.data.fundingBody || null,
      slots,
      startDate,
      lat: where?.lat ?? null,
      lng: where?.lng ?? null,
      agencyId: user.agencyId,
      createdById: user.id,
    },
  });
  await recordAudit(user, {
    action: "bid.referral",
    summary: `Added referral ${r.reference} from ${r.source}`,
    targetType: "Referral",
    targetId: r.id,
  });
  revalidatePath(PATH);
  redirect(`${PATH}?r=${r.id}`);
}

async function own(agencyId: string, id: string) {
  return prisma.referral.findFirst({ where: { id, agencyId } });
}

export async function recordBid(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const r = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!r) return { error: "Referral not found." };
  const rate = Number(formData.get("rate"));
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1000)
    return { error: "Enter your rate per hour, like 26.50" };
  await prisma.referral.update({
    where: { id: r.id },
    data: { status: "BID", bidRatePence: Math.round(rate * 100) },
  });
  await recordAudit(user, {
    action: "bid.submitted",
    summary: `Bid £${rate.toFixed(2)}/h for referral ${r.reference}`,
    targetType: "Referral",
    targetId: r.id,
  });
  revalidatePath(PATH);
  return { ok: "Bid recorded." };
}

export async function decide(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const r = await own(user.agencyId, String(formData.get("id") ?? ""));
  const to = String(formData.get("status") ?? "");
  if (!r || !["WON", "LOST", "PASSED"].includes(to)) return;
  await prisma.referral.update({
    where: { id: r.id },
    data: { status: to, decidedAt: new Date() },
  });
  await recordAudit(user, {
    action: `bid.${to.toLowerCase()}`,
    summary: `Referral ${r.reference}: ${{ WON: "won", LOST: "lost", PASSED: "passed on" }[to]}`,
    targetType: "Referral",
    targetId: r.id,
  });
  revalidatePath(PATH);
}

/** A won referral becomes a Package (logistics only); its rota is set up from there. */
export async function makePackage(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const r = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!r || r.status !== "WON" || r.packageId) return;
  const pkg = await prisma.package.create({
    data: {
      agencyId: user.agencyId,
      kind: "CARE_RECEIVER",
      name: `Ref ${r.reference}`.slice(0, 60),
      postcode: /\d[A-Z]{2}$/.test(r.postcode.replace(/\s+/g, ""))
        ? r.postcode
        : null,
      lat: r.lat,
      lng: r.lng,
      fundingBody: r.fundingBody ?? r.source,
      hourlyRate: r.bidRatePence ? (r.bidRatePence / 100).toFixed(2) : null,
    },
  });
  await prisma.referral.update({
    where: { id: r.id },
    data: { packageId: pkg.id },
  });
  await recordAudit(user, {
    action: "bid.package",
    summary: `Made Package ${pkg.name} from won referral ${r.reference}`,
    targetType: "Package",
    targetId: pkg.id,
  });
  redirect(`/workforce/teams/${pkg.id}`);
}

export async function removeReferral(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const r = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!r) return;
  await prisma.referral.delete({ where: { id: r.id } });
  await recordAudit(user, {
    action: "bid.removed",
    summary: `Removed referral ${r.reference}`,
    targetType: "Referral",
    targetId: r.id,
  });
  revalidatePath(PATH);
  redirect(PATH);
}
