// The inbox (D82, after Tenurage's Teamline inbox): everything that hands work
// to a person goes through sendToInbox, so there's one place to look. An item
// is for one person, or for anyone in the office. No care details.
import { prisma } from "./db";
import { sendEmail } from "./email";
import { absoluteUrl } from "./url";

export const INBOX_SOURCE = {
  pushbots: "Pushbots",
  associate: "Associate",
  gateway: "Gateway",
  peak: "Peak",
  office: "Office",
} as const;
export type InboxSource = keyof typeof INBOX_SOURCE;

export interface NewInboxItem {
  /** Sending the same key again updates the item, and opens it if it was done. */
  key: string;
  from: InboxSource;
  title: string;
  body?: string;
  /** A page in Flowstate, "/shifts/requests". Anything else is left out. */
  href?: string;
  urgent?: boolean;
  /** Who it's for. Null is anyone in the office. */
  userId?: string | null;
  /** Who is emailed about it: whoever it's for, everyone in the office, or nobody. */
  email?: "them" | "office" | "nobody";
}

const OFFICE = {
  role: { in: ["ADMIN" as const, "COORDINATOR" as const] },
  deactivatedAt: null,
};
const inApp = (href?: string) =>
  href && /^\/(?![/\\])[^\s\\]*$/.test(href) ? href : null;

/** Puts something in the inbox. If the person has left, it goes to anyone in the office. Never throws. */
export async function sendToInbox(
  agencyId: string,
  i: NewInboxItem,
): Promise<string | null> {
  try {
    const to = i.userId
      ? await prisma.user.findFirst({
          where: { id: i.userId, agencyId, ...OFFICE },
        })
      : null;
    const data = {
      source: i.from,
      title: i.title.trim().slice(0, 160),
      body: (i.body ?? "").trim().slice(0, 2000),
      href: inApp(i.href),
      urgent: i.urgent ?? false,
      userId: to?.id ?? null,
      sentAt: new Date(),
    };
    const item = await prisma.inboxItem.upsert({
      where: { agencyId_key: { agencyId, key: i.key } },
      create: { agencyId, key: i.key, ...data },
      update: { ...data, doneAt: null, doneById: null },
    });
    const mail = i.email ?? "them";
    const people =
      mail === "office"
        ? await prisma.user.findMany({ where: { agencyId, ...OFFICE } })
        : mail === "them" && to
          ? [to]
          : [];
    if (people.length) {
      const link = await absoluteUrl("/watchboard/inbox");
      await Promise.all(
        people.map((u) =>
          sendEmail({
            to: u.email,
            subject: `${data.urgent ? "Urgent: " : ""}${data.title}`,
            text: `${data.title}${data.body ? `\n\n${data.body}` : ""}\n\nIt's in your Flowstate inbox: ${link}`,
          }),
        ),
      );
    }
    return item.id;
  } catch (error) {
    console.error("inbox: couldn't send", i.key, error);
    return null;
  }
}

/** What's waiting for one person: theirs, and anyone's. Urgent first. */
export const inboxFor = (user: { id: string; agencyId: string }, take = 100) =>
  prisma.inboxItem.findMany({
    where: {
      agencyId: user.agencyId,
      doneAt: null,
      OR: [{ userId: user.id }, { userId: null }],
    },
    orderBy: [{ urgent: "desc" }, { sentAt: "desc" }],
    take,
  });

export const inboxCount = (user: { id: string; agencyId: string }) =>
  prisma.inboxItem.count({
    where: {
      agencyId: user.agencyId,
      doneAt: null,
      OR: [{ userId: user.id }, { userId: null }],
    },
  });

/** Ticks one off. Only the person it's for, or anyone when it's for anyone. */
export async function finishInbox(
  user: { id: string; agencyId: string },
  id: string,
): Promise<{ title: string; key: string } | null> {
  const item = await prisma.inboxItem.findFirst({
    where: {
      id,
      agencyId: user.agencyId,
      doneAt: null,
      OR: [{ userId: user.id }, { userId: null }],
    },
  });
  if (!item) return null;
  await prisma.inboxItem.update({
    where: { id },
    data: { doneAt: new Date(), doneById: user.id },
  });
  return item;
}

/** What it was about has been dealt with somewhere else. */
export const closeInbox = (agencyId: string, key: string) =>
  prisma.inboxItem.updateMany({
    where: { agencyId, key, doneAt: null },
    data: { doneAt: new Date() },
  });
