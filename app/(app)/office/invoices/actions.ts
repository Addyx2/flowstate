"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { generateInvoices, money, NEXT, PAYMENT_DAYS, ukMonth, type InvoiceStatus } from "@/lib/invoices";

const PATH = "/office/invoices";

export async function generate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const period = ukMonth(String(formData.get("month") ?? ""));
  if (!period) return { error: "Choose a month." };
  if (period.start > new Date()) return { error: "That month hasn't started yet." };
  const result = await generateInvoices(user.agencyId, period.start, period.end, user.id);
  const month = period.start.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Europe/London" });
  if (result.created.length) {
    await recordAudit(user, { action: "invoice.generate", summary: `Drafted ${result.created.length} invoice${result.created.length === 1 ? "" : "s"} for ${month} (${money(result.created.reduce((n, c) => n + c.totalPence, 0))})` });
  }
  revalidatePath(PATH);
  const parts = [result.created.length ? `Drafted ${result.created.length} invoice${result.created.length === 1 ? "" : "s"} for ${month}.` : `Nothing new to invoice for ${month}.`];
  if (result.noRate.length) parts.push(`No hourly rate set, so not invoiced: ${result.noRate.join(", ")}. Add a rate on the Package.`);
  return result.created.length ? { ok: parts.join(" ") } : { error: parts.join(" ") };
}

async function own(agencyId: string, id: string) {
  return prisma.invoice.findFirst({ where: { id, agencyId } });
}

export async function setStatus(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const inv = await own(user.agencyId, String(formData.get("id") ?? ""));
  const to = String(formData.get("status") ?? "") as InvoiceStatus;
  if (!inv || !NEXT[inv.status as InvoiceStatus]?.includes(to)) return;
  const now = new Date();
  await prisma.invoice.update({
    where: { id: inv.id },
    data: { status: to, ...(to === "ISSUED" ? { issuedAt: now, dueAt: new Date(now.getTime() + PAYMENT_DAYS * 86_400_000) } : {}), ...(to === "PAID" ? { paidAt: now } : {}) },
  });
  const verb = { ISSUED: "Issued", PAID: "Marked paid", VOID: "Voided", DRAFT: "Reopened" }[to];
  await recordAudit(user, { action: `invoice.${to.toLowerCase()}`, summary: `${verb} invoice ${inv.number} (${money(inv.totalPence)}) to ${inv.billTo}`, targetType: "Invoice", targetId: inv.id });
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${inv.id}`);
}

export async function deleteDraft(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const inv = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!inv || inv.status !== "DRAFT") return;
  await prisma.invoice.delete({ where: { id: inv.id } });
  await recordAudit(user, { action: "invoice.delete", summary: `Deleted draft invoice ${inv.number}`, targetType: "Invoice", targetId: inv.id });
  revalidatePath(PATH);
  redirect(PATH);
}

export async function setBillTo(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const inv = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!inv) return { error: "Invoice not found." };
  if (inv.status !== "DRAFT") return { error: "Only a draft can be changed." };
  const billTo = z.string().trim().min(2, "Who is it to?").max(200).safeParse(formData.get("billTo"));
  if (!billTo.success) return { error: billTo.error.issues[0]?.message };
  await prisma.invoice.update({ where: { id: inv.id }, data: { billTo: billTo.data } });
  revalidatePath(`${PATH}/${inv.id}`);
  return { ok: "Saved." };
}
