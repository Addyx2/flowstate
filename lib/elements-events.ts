// What Flowstate does with each event an Element sends (D37). Nothing here
// changes a rota by itself: events that need a person stay on the Element's
// page (and the Watchboard) until someone marks them done.
import { Prisma } from "@prisma/client";

import { prisma } from "./db";
import { closeInbox, sendToInbox } from "./inbox";

export interface ElementsWebhook {
  id: string;
  type: string;
  installation: { id: string; module: string; tenantId: string };
  data: Record<string, unknown>;
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Whether an event needs someone in the organisation, and how soon. */
export function attention(event: Pick<ElementsWebhook, "type" | "data">): {
  needsAttention: boolean;
  urgent: boolean;
} {
  switch (event.type) {
    case "gateway.enquiry.received":
    case "gateway.message.left":
      return { needsAttention: true, urgent: false };
    case "gateway.handover.requested":
      return { needsAttention: true, urgent: event.data.urgent === true };
    case "gateway.absence.reported":
      // A carer can't make a shift: someone has to cover it.
      return { needsAttention: true, urgent: true };
    case "peak.reward.redeemed":
      // Until Office → Payroll exists, every reward (cash-outs too) is given by hand.
      return { needsAttention: true, urgent: false };
    default:
      return { needsAttention: false, urgent: false };
  }
}

/** One line saying what happened, for the Element's page and the Watchboard. */
export function describe(type: string, data: Record<string, unknown>): string {
  const who =
    str(data.name) ?? str(data.from) ?? str(data.callerName) ?? "Someone";
  const summary =
    str(data.summary) ?? str(data.message) ?? str(data.need) ?? "";
  switch (type) {
    case "gateway.enquiry.received":
      return `New enquiry from ${who}${summary ? `: ${summary}` : ""}`;
    case "gateway.message.left":
      return `Message from ${who}${summary ? `: ${summary}` : ""}`;
    case "gateway.handover.requested":
      return `${who} needs a person${summary ? `: ${summary}` : ""}`;
    case "gateway.absence.reported":
      return `${who} can't make a shift${str(data.date) ? ` on ${str(data.date)}` : ""}${str(data.shift) ? ` (${str(data.shift)})` : ""}. Cover it from Shifts or Pushbots.`;
    case "gateway.call.completed":
      return `Conversation with ${who} ended${summary ? `: ${summary}` : ""}`;
    case "peak.reward.redeemed": {
      // Peak Gems: traded for Chorals, or issued outright by a manager.
      if (data.kind === "gem") {
        const gem = str(data.reward) ?? "a Gem";
        return `${who} ${data.issued === true ? "was given" : "traded Chorals for"} the Peak Gem ${gem}. Arrange it with them.`;
      }
      const pence =
        typeof data.amountPence === "number" ? data.amountPence : null;
      const reward =
        str(data.reward) ??
        (data.kind === "cash_out" ? "a cash-out" : "a reward");
      const amount =
        pence && !reward.includes("£") ? ` (£${(pence / 100).toFixed(2)})` : "";
      return `${who} was approved ${reward}${amount}. Give it by hand: Office → Payroll isn't built yet.`;
    }
    default:
      return type;
  }
}

export type HandleResult =
  | { ok: true; duplicate?: boolean }
  | { ok: false; status: number; error: string };

export async function handleElementsWebhook(
  event: ElementsWebhook,
): Promise<HandleResult> {
  const agencyId = event.installation.tenantId;
  const install = await prisma.elementInstall.findFirst({
    where: { agencyId, installationId: event.installation.id },
  });
  if (!install)
    return { ok: false, status: 404, error: "Unknown installation" };
  const needs = attention(event);
  let closed: string[] = [];
  try {
    await prisma.$transaction(async (tx) => {
      await tx.elementEvent.create({
        data: {
          agencyId,
          eventId: event.id,
          type: event.type,
          data: event.data as Prisma.InputJsonValue,
          ...needs,
        },
      });
      // A closed conversation no longer needs a person.
      const conversationId = str(event.data.conversationId);
      if (event.type === "gateway.call.completed" && conversationId) {
        const waiting = {
          agencyId,
          type: "gateway.handover.requested",
          resolvedAt: null,
          data: { path: ["conversationId"], equals: conversationId },
        };
        closed = (
          await tx.elementEvent.findMany({
            where: waiting,
            select: { eventId: true },
          })
        ).map((e) => e.eventId);
        await tx.elementEvent.updateMany({
          where: waiting,
          data: { resolvedAt: new Date(), resolvedBy: "Closed in Gateway" },
        });
      }
    });
  } catch (error) {
    // The same event delivered twice: already handled.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return { ok: true, duplicate: true };
    throw error;
  }
  for (const id of closed) await closeInbox(agencyId, `element:${id}`);
  if (needs.needsAttention) {
    const module = event.type.startsWith("peak.") ? "peak" : "gateway";
    await sendToInbox(agencyId, {
      key: `element:${event.id}`,
      from: module,
      title: describe(event.type, event.data),
      href: `/elements/${module}`,
      urgent: needs.urgent,
      email: needs.urgent ? "office" : "nobody",
    });
  }
  return { ok: true };
}
