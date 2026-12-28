"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { FormState } from "@/components/ActionForm";
import { requireAdmin, requireOffice, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { openDemo, restartDemo } from "@/lib/demo";
import { handleInbound } from "@/lib/pushbots";
import { allow } from "@/lib/rate-limit";

/** Whose demo this is, when we're in one. getSessionUser has already checked they're still signed in. */
const ownerOf = (demoForId: string) =>
  prisma.user.findUniqueOrThrow({ where: { id: demoForId } });

export async function openMyDemo(): Promise<void> {
  const user = await requireAdmin();
  if (!user.agency.demoForId) await setSessionCookie(await openDemo(user));
  redirect("/watchboard");
}

export async function startAgain(): Promise<void> {
  const user = await requireOffice();
  if (!user.agency.demoForId) redirect("/watchboard");
  if (await allow(`demo:${user.agency.demoForId}`, 10, 3600))
    await setSessionCookie(
      await restartDemo(await ownerOf(user.agency.demoForId)),
    );
  redirect("/watchboard");
}

export async function leaveDemo(): Promise<void> {
  const user = await requireOffice();
  if (user.agency.demoForId)
    await setSessionCookie(await ownerOf(user.agency.demoForId));
  redirect("/watchboard");
}

/** In a demo, plays the carer: their text arrives as if they'd sent it. */
export async function replyAs(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOffice();
  if (!user.agency.demoForId)
    return { error: "You can only reply as someone in your demo." };
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { error: "Write their text." };
  const [carer, bot] = await Promise.all([
    prisma.carer.findFirst({
      where: {
        id: String(formData.get("carerId") ?? ""),
        agencyId: user.agencyId,
      },
    }),
    prisma.pushbot.findUnique({ where: { agencyId: user.agencyId } }),
  ]);
  if (!carer?.phone || !bot) return { error: "Choose a carer." };
  const reply = await handleInbound(bot.id, carer.phone, text, null);
  revalidatePath("/", "layout");
  return { ok: reply ? `They got back: "${reply}"` : "Sent. No answer needed." };
}
