"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { runProposal } from "@/lib/assist";
import {
  chatView,
  deleteChat,
  pinChat,
  renameChat,
  type ChatView,
} from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logRound, objectOfInput } from "@/lib/rounds";

/** The coordinator confirms or declines a change Assist proposed. */
export async function decideProposal(
  id: string,
  approve: boolean,
): Promise<{ ok: boolean; message: string }> {
  const user = await requireOffice();
  // Only the person Assist proposed it to, only once.
  const mine = { id, agencyId: user.agencyId, userId: user.id };
  const action = await prisma.assistAction.findFirst({
    where: { ...mine, status: "PROPOSED" },
  });
  if (!action)
    return { ok: false, message: "That proposal has already been handled." };
  if (!approve) {
    await prisma.assistAction.update({
      where: { id },
      data: { status: "DECLINED" },
    });
    return { ok: true, message: "Declined. Nothing changed." };
  }
  // Claim it first, so pressing Confirm twice can't make the change twice.
  const claimed = await prisma.assistAction.updateMany({
    where: { ...mine, status: "PROPOSED" },
    data: { status: "RUNNING" },
  });
  if (!claimed.count)
    return { ok: false, message: "That proposal has already been handled." };
  const result = await runProposal(user, action);
  await prisma.assistAction.update({
    where: { id },
    data: {
      status: result.ok ? "DONE" : "FAILED",
      result: result.ok ? result.message : result.error,
    },
  });
  if (result.ok) {
    const input = action.input as Record<string, unknown>;
    await logRound(user, {
      kind: "CHANGE",
      title: action.summary,
      detail: result.message,
      chatId: action.conversationId,
      ...(await objectOfInput(user.agencyId, input)),
    });
    for (const p of [
      "/watchboard",
      "/shifts/open",
      "/shifts/manage",
      "/shifts/requests",
      "/persona/rounds",
    ])
      revalidatePath(p);
  }
  return { ok: result.ok, message: result.ok ? result.message : result.error };
}

/** A saved chat, for the Assist panel. Null if it's gone or not yours. */
export async function loadChat(id: string): Promise<ChatView | null> {
  const user = await requireOffice();
  return chatView(user, String(id).slice(0, 64));
}

export async function renameChatAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await renameChat(
    user,
    String(formData.get("id") ?? ""),
    String(formData.get("title") ?? ""),
  );
  revalidatePath("/persona/assist", "layout");
}

export async function pinChatAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await pinChat(
    user,
    String(formData.get("id") ?? ""),
    formData.get("pinned") === "yes",
  );
  revalidatePath("/persona/assist", "layout");
}

export async function deleteChatAction(formData: FormData): Promise<void> {
  const user = await requireOffice();
  await deleteChat(user, String(formData.get("id") ?? ""));
  revalidatePath("/persona/assist", "layout");
  redirect("/persona/assist");
}
