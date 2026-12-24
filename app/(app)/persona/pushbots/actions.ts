"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { recordAudit } from "@/lib/audit";
import { requireAdmin, requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cancelCampaign, pushbotFor, startCampaign } from "@/lib/pushbots";
import { toE164 } from "@/lib/sms";

const PATH = "/persona/pushbots";

export async function startFilling(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const result = await startCampaign(
    user.agencyId,
    String(formData.get("shiftId") ?? ""),
    user,
  );
  revalidatePath(PATH);
  if (!result.ok) return { error: result.error };
  return {
    ok: result.offered
      ? `Offered to ${result.offered} carer${result.offered === 1 ? "" : "s"}.`
      : "Nobody could be offered it.",
  };
}

export async function stopFilling(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await cancelCampaign(
    user.agencyId,
    String(formData.get("campaignId") ?? ""),
    user,
  );
  revalidatePath(PATH);
}

const settings = z.object({
  name: z.string().trim().min(2, "Give it a name").max(30),
  enabled: z.literal("on").optional(),
  number: z.string().trim().max(20).optional(),
  waveSize: z.coerce.number().int().min(1).max(20),
  waveGapMins: z.coerce.number().int().min(15).max(240),
});

export async function saveSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = settings.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const number = parsed.data.number ? toE164(parsed.data.number) : null;
  if (parsed.data.number && !number)
    return {
      error:
        "That number doesn't look right. Use the full number, e.g. +44 7700 900123.",
    };
  const bot = await pushbotFor(user.agencyId);
  if (
    number &&
    (await prisma.pushbot.findFirst({ where: { number, id: { not: bot.id } } }))
  )
    return {
      error: "That number is already used by another organisation's Pushbot.",
    };
  await prisma.pushbot.update({
    where: { id: bot.id },
    data: {
      name: parsed.data.name,
      enabled: parsed.data.enabled === "on",
      number,
      waveSize: parsed.data.waveSize,
      waveGapMins: parsed.data.waveGapMins,
    },
  });
  await recordAudit(user, {
    action: "pushbot.settings",
    summary: `Pushbot settings saved (${parsed.data.enabled === "on" ? "on" : "off"}, ${parsed.data.waveSize} a wave, every ${parsed.data.waveGapMins} minutes)`,
    targetType: "Pushbot",
    targetId: bot.id,
  });
  revalidatePath(PATH);
  return { ok: "Saved." };
}
