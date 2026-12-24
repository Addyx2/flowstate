"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { FormState } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import {
  endContract,
  poundsToPence,
  saveContract,
  savePayer,
  saveRateCard,
} from "@/lib/funding";
import { ukDate } from "@/lib/invoices";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");

function refresh() {
  revalidatePath("/office/payers");
  revalidatePath("/office/payers/rate-cards");
}

export async function savePayerAction(
  _prev: FormState,
  f: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const id = s(f, "id") || undefined;
  const res = await savePayer(
    user,
    {
      name: s(f, "name"),
      kind: s(f, "kind"),
      contactName: s(f, "contactName"),
      email: s(f, "email"),
      phone: s(f, "phone"),
      address: s(f, "address"),
      sendBy: s(f, "sendBy"),
      paymentMethod: s(f, "paymentMethod"),
      reference: s(f, "reference"),
      paymentDays: Number(s(f, "paymentDays") || 30),
    },
    id,
  );
  if (!res.ok) return { error: res.error };
  refresh();
  if (!id) redirect(`/office/payers?id=${res.id}`);
  return { ok: "Saved." };
}

export async function saveRateCardAction(
  _prev: FormState,
  f: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const res = await saveRateCard(
    user,
    {
      name: s(f, "name"),
      weekdayPence: poundsToPence(f.get("weekday")),
      weekendPence: poundsToPence(f.get("weekend")),
      bankHolidayPence: poundsToPence(f.get("bankHoliday")),
      visitFeePence: poundsToPence(f.get("visitFee")),
      minMinutes: Number(s(f, "minMinutes") || 0),
      roundTo: Number(s(f, "roundTo") || 1),
    },
    s(f, "id") || undefined,
  );
  if (!res.ok) return { error: res.error };
  refresh();
  return { ok: "Rate card saved." };
}

export async function addContractAction(
  _prev: FormState,
  f: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const startsOn = ukDate(s(f, "startsOn"));
  if (!startsOn) return { error: "Choose when it starts." };
  const hours = s(f, "weeklyHours").trim();
  const res = await saveContract(user, {
    payerId: s(f, "payerId"),
    packageId: s(f, "packageId"),
    rateCardId: s(f, "rateCardId"),
    service: s(f, "service"),
    reference: s(f, "reference"),
    cycle: s(f, "cycle"),
    weeklyHours: hours ? Number(hours) : null,
    priority: Number(s(f, "priority") || 1),
    // Stored as a calendar date.
    startsOn: new Date(`${s(f, "startsOn")}T00:00:00Z`),
  });
  if (!res.ok) return { error: res.error };
  refresh();
  revalidatePath(`/packages/${s(f, "packageId")}`);
  return { ok: "Contract added." };
}

export async function endContractAction(f: FormData): Promise<void> {
  const user = await requireAdmin();
  const day = s(f, "endsOn") || new Date().toISOString().slice(0, 10);
  if (!ukDate(day)) return;
  await endContract(user, s(f, "id"), new Date(`${day}T00:00:00Z`));
  refresh();
}
