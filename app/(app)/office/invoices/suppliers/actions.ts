"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, ukMonth } from "@/lib/invoices";
import {
  SUPPLIER_NEXT,
  type SupplierInvoiceStatus,
} from "@/lib/supplier-invoices";

const PATH = "/office/invoices/suppliers";

const schema = z.object({
  supplyAgencyId: z.string().min(1, "Choose the agency"),
  reference: z.string().trim().min(1, "Add their invoice number").max(60),
  month: z.string(),
  hours: z.coerce.number().min(0, "Hours can't be negative").max(5000),
  amount: z.coerce
    .number()
    .min(0, "The amount can't be negative")
    .max(1_000_000),
});

export async function recordInvoice(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const period = ukMonth(parsed.data.month);
  if (!period) return { error: "Choose the month it covers." };
  const agency = await prisma.supplyAgency.findFirst({
    where: { id: parsed.data.supplyAgencyId, agencyId: user.agencyId },
  });
  if (!agency) return { error: "Choose the agency." };
  if (
    await prisma.supplierInvoice.findUnique({
      where: {
        supplyAgencyId_reference: {
          supplyAgencyId: agency.id,
          reference: parsed.data.reference,
        },
      },
    })
  ) {
    return {
      error: `${agency.name}'s invoice ${parsed.data.reference} is already recorded.`,
    };
  }
  const inv = await prisma.supplierInvoice.create({
    data: {
      agencyId: user.agencyId,
      supplyAgencyId: agency.id,
      reference: parsed.data.reference,
      periodStart: period.start,
      periodEnd: period.end,
      minutes: Math.round(parsed.data.hours * 60),
      amountPence: Math.round(parsed.data.amount * 100),
      createdById: user.id,
    },
  });
  await recordAudit(user, {
    action: "invoice.supplier_received",
    summary: `Recorded ${agency.name}'s invoice ${inv.reference} for ${money(inv.amountPence)}`,
    targetType: "SupplierInvoice",
    targetId: inv.id,
  });
  revalidatePath(PATH);
  return { ok: "Recorded. Check it against your confirmed hours below." };
}

export async function setSupplierStatus(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const inv = await prisma.supplierInvoice.findFirst({
    where: { id: String(formData.get("id") ?? ""), agencyId: user.agencyId },
    include: { supplyAgency: true },
  });
  const to = String(formData.get("status") ?? "") as SupplierInvoiceStatus;
  if (!inv || !SUPPLIER_NEXT[inv.status as SupplierInvoiceStatus]?.includes(to))
    return;
  const note =
    to === "QUERIED"
      ? String(formData.get("note") ?? "")
          .trim()
          .slice(0, 300) || null
      : inv.note;
  await prisma.supplierInvoice.update({
    where: { id: inv.id },
    data: {
      status: to,
      note,
      ...(to === "PAID" ? { paidAt: new Date() } : { decidedAt: new Date() }),
    },
  });
  const verb = {
    APPROVED: "Approved",
    QUERIED: "Queried",
    PAID: "Marked paid",
    RECEIVED: "Reopened",
  }[to];
  await recordAudit(user, {
    action: `invoice.supplier_${to.toLowerCase()}`,
    summary: `${verb} ${inv.supplyAgency.name}'s invoice ${inv.reference} (${money(inv.amountPence)})${to === "QUERIED" && note ? `: ${note}` : ""}`,
    targetType: "SupplierInvoice",
    targetId: inv.id,
  });
  revalidatePath(PATH);
}
