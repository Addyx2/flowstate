"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/ActionForm";
import { runAction } from "@/lib/actions";
import { formInput } from "@/lib/actions/schema";
import { recordAudit } from "@/lib/audit";
import { requireAdmin, requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { provisionNumber } from "@/lib/pushbot-number";
import { cancelCampaign, pushbotFor } from "@/lib/pushbots";
import { senderProblem } from "@/lib/sender-id";
import { displayPhone, toE164 } from "@/lib/sms";

const PATH = "/persona/pushbots";

export async function startFilling(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const result = await runAction("fill_by_text", formInput(formData), {
    user,
    via: "form",
  });
  revalidatePath(PATH);
  return result.ok ? { ok: result.message } : { error: result.error };
}

/** Texts a carer something the office wrote; their answer comes back to whoever sent it. */
export async function sendCarerText(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  const result = await runAction("text_carer", formInput(formData), {
    user,
    via: "form",
  });
  revalidatePath(PATH);
  return result.ok ? { ok: `${result.message}.` } : { error: result.error };
}

export async function buyNumber(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAdmin();
  if (formData.get("agree") !== "on")
    return { error: "Tick the box to agree to the monthly charge." };
  const bot = await pushbotFor(user.agencyId);
  const result = await provisionNumber(bot.id);
  revalidatePath(PATH);
  if (!result.ok) return { error: result.error };
  await recordAudit(user, {
    action: "pushbot.number",
    summary: `Bought ${displayPhone(result.number)} for ${bot.name}`,
    targetType: "Pushbot",
    targetId: bot.id,
  });
  return { ok: `${bot.name}'s number is ${displayPhone(result.number)}.` };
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
  reminders: z.literal("on").optional(),
  reminderAt: z
    .string()
    .regex(/^(0[89]|1\d):[0-5]\d$/, "Reminders go between 8am and 8pm."),
  textAs: z.enum(["name", "number"]),
  senderId: z.string().trim().max(20).optional(),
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
  const senderId = parsed.data.senderId || null;
  const problem = senderId && senderProblem(senderId, user.agency.name);
  if (problem) return { error: problem };
  const bot = await pushbotFor(user.agencyId);
  // A bought number is changed by Aultrum, not by typing over it.
  if (bot.numberSid && number !== bot.number)
    return {
      error: `${bot.name}'s number was bought through Flowstate, so it can't be changed here.`,
    };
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
      reminders: parsed.data.reminders === "on",
      reminderAt: parsed.data.reminderAt,
      textAs: parsed.data.textAs,
      senderId,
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
