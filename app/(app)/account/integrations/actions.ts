"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DIVISIONS, isDivision, refreshBankHolidays } from "@/lib/integrations/bank-holidays";
import { allow } from "@/lib/rate-limit";

const PATH = "/account/integrations";

export async function saveDivision(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const division = formData.get("division");
  if (!isDivision(division)) return { error: "Choose a nation." };
  await prisma.agency.update({ where: { id: user.agencyId }, data: { bankHolidayDivision: division } });
  await recordAudit(user, { action: "integration.bank-holidays", summary: `Bank holidays set to ${DIVISIONS[division]}`, targetType: "Agency", targetId: user.agencyId });
  revalidatePath(PATH);
  return { ok: "Saved." };
}

export async function refreshNow(_prev: FormState): Promise<FormState> {
  const user = await requireAdmin();
  if (!(await allow(`bank-holidays:${user.agencyId}`, 5, 3600))) return { error: "Updated recently. Try again in a while." };
  const result = await refreshBankHolidays();
  revalidatePath(PATH);
  return result.ok ? { ok: `Updated from GOV.UK: ${result.count} dates.` } : { error: `Couldn't update: ${result.error}. The last calendar stays in use.` };
}
