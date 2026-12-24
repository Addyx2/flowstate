"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  generateContractInvoices,
  isCycle,
  periodFor,
  type Cycle,
} from "@/lib/funding";
import {
  generateInvoices,
  money,
  NEXT,
  PAYMENT_DAYS,
  type InvoiceStatus,
} from "@/lib/invoices";

const PATH = "/office/invoices";

export async function generate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const cycle = String(formData.get("cycle") ?? "MONTHLY");
  if (!isCycle(cycle)) return { error: "Choose a cycle." };
  const period = periodFor(cycle, String(formData.get("from") ?? ""));
  if (!period) return { error: "Choose a date in the period." };
  if (period.start > new Date())
    return { error: "That period hasn't started yet." };
  const label = periodLabel(cycle, period.start, period.end);
  // Contracts on this cycle (D75); on a monthly run, Packages with no contract are billed at their own rate too (D38).
  const run = await generateContractInvoices(
    user.agencyId,
    cycle,
    period.start,
    period.end,
    user.id,
  );
  const legacy =
    cycle === "MONTHLY"
      ? await generateInvoices(user.agencyId, period.start, period.end, user.id)
      : { created: [], noRate: [] };
  const created = run.created.length + legacy.created.length;
  const total = [...run.created, ...legacy.created].reduce(
    (n, c) => n + c.totalPence,
    0,
  );
  if (created)
    await recordAudit(user, {
      action: "invoice.generate",
      summary: `Drafted ${created} invoice${created === 1 ? "" : "s"} for ${label} (${money(total)})`,
    });
  revalidatePath(PATH);
  const parts = [
    created
      ? `Drafted ${created} invoice${created === 1 ? "" : "s"} for ${label}.`
      : `Nothing new to invoice for ${label}.`,
  ];
  if (run.unfunded.length)
    parts.push(
      `Not covered by any contract, so not invoiced: ${run.unfunded.map((u) => `${u.packageName} (${u.visits} visit${u.visits === 1 ? "" : "s"})`).join(", ")}. Check the commissioned hours or add a payer.`,
    );
  if (legacy.noRate.length)
    parts.push(
      `No payer or hourly rate, so not invoiced: ${legacy.noRate.join(", ")}.`,
    );
  return created ? { ok: parts.join(" ") } : { error: parts.join(" ") };
}

function periodLabel(cycle: Cycle, start: Date, end: Date) {
  if (cycle === "MONTHLY")
    return start.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "Europe/London",
    });
  const f = (d: Date) =>
    d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "Europe/London",
    });
  return `${f(start)} – ${f(new Date(end.getTime() - 1))}`;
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
  // A payer's own terms (D75), else the default.
  const days = inv.payerId
    ? ((
        await prisma.payer.findUnique({
          where: { id: inv.payerId },
          select: { paymentDays: true },
        })
      )?.paymentDays ?? PAYMENT_DAYS)
    : PAYMENT_DAYS;
  await prisma.invoice.update({
    where: { id: inv.id },
    data: {
      status: to,
      ...(to === "ISSUED"
        ? { issuedAt: now, dueAt: new Date(now.getTime() + days * 86_400_000) }
        : {}),
      ...(to === "PAID" ? { paidAt: now } : {}),
    },
  });
  const verb = {
    ISSUED: "Issued",
    PAID: "Marked paid",
    VOID: "Voided",
    DRAFT: "Reopened",
  }[to];
  await recordAudit(user, {
    action: `invoice.${to.toLowerCase()}`,
    summary: `${verb} invoice ${inv.number} (${money(inv.totalPence)}) to ${inv.billTo}`,
    targetType: "Invoice",
    targetId: inv.id,
  });
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${inv.id}`);
}

export async function deleteDraft(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const inv = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!inv || inv.status !== "DRAFT") return;
  await prisma.invoice.delete({ where: { id: inv.id } });
  await recordAudit(user, {
    action: "invoice.delete",
    summary: `Deleted draft invoice ${inv.number}`,
    targetType: "Invoice",
    targetId: inv.id,
  });
  revalidatePath(PATH);
  redirect(PATH);
}

export async function setBillTo(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const inv = await own(user.agencyId, String(formData.get("id") ?? ""));
  if (!inv) return { error: "Invoice not found." };
  if (inv.status !== "DRAFT") return { error: "Only a draft can be changed." };
  const billTo = z
    .string()
    .trim()
    .min(2, "Who is it to?")
    .max(200)
    .safeParse(formData.get("billTo"));
  if (!billTo.success) return { error: billTo.error.issues[0]?.message };
  await prisma.invoice.update({
    where: { id: inv.id },
    data: { billTo: billTo.data },
  });
  revalidatePath(`${PATH}/${inv.id}`);
  return { ok: "Saved." };
}
