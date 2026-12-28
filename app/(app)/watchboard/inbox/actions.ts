"use server";

import { revalidatePath } from "next/cache";

import { recordAudit } from "@/lib/audit";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { finishInbox } from "@/lib/inbox";

export async function done(formData: FormData): Promise<void> {
  const user = await requireOffice();
  const item = await finishInbox(user, String(formData.get("id") ?? ""));
  if (!item) return;
  // The same thing on the add-on's own page, or Associate's, is done too.
  const [kind, ...rest] = item.key.split(":");
  const ref = rest.join(":");
  if (kind === "element")
    await prisma.elementEvent.updateMany({
      where: { eventId: ref, agencyId: user.agencyId, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedBy: user.name },
    });
  if (kind === "watch")
    await prisma.directive.updateMany({
      where: { id: ref, userId: user.id, seenAt: null },
      data: { seenAt: new Date() },
    });
  await recordAudit(user, {
    action: "inbox.done",
    summary: `Dealt with: ${item.title}`,
    targetType: "InboxItem",
    targetId: String(formData.get("id")),
  });
  revalidatePath("/watchboard", "layout");
}
