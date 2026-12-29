// Texting for Pushbots (D36): numbers, Twilio, and reading replies.
// Twilio is used when TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set and the
// organisation's Pushbot has a number; otherwise each text is recorded as
// NOT_SENT, so the page shows exactly what would have gone out. Every text
// goes through sendText, which keeps to 8am to 8pm UK time (D81).
import { createHmac, timingSafeEqual } from "node:crypto";

import { spend, spent, textParts } from "./credits";
import { prisma } from "./db";
import { isDemo } from "./demo/is";
import { fromName, senderOf, wantsReply } from "./sender-id";
import { nextTextingTime, textingHours } from "./time";
import { sendSms, smsConfigured, TwilioError } from "./twilio";

export { smsConfigured } from "./twilio";

// ── Phone numbers (from Pleasant) ────────────────────────────────────────

/** A UK or international number as E.164 ("+447700900123"), or null. */
export function toE164(
  raw: string | null | undefined,
  defaultCountry = "44",
): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[\s().-]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (digits.startsWith("+"))
    digits = digits.replace(/^\+44\(?0\)?/, "+44").replace(/^\+440/, "+44");
  else if (digits.startsWith("0"))
    digits = `+${defaultCountry}${digits.slice(1)}`;
  else return null;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** "+447700900123" → "07700 900123". */
export function displayPhone(e164: string): string {
  return e164.startsWith("+44") && e164.length === 13
    ? `0${e164.slice(3, 7)} ${e164.slice(7)}`
    : e164;
}

// ── Reading replies ──────────────────────────────────────────────────────

const YES = new Set(["YES", "Y", "YEAH", "YEP", "ACCEPT", "OK", "OKAY"]);
const NO = new Set(["NO", "N", "NOPE", "DECLINE", "PASS"]);

/** "YES", "yes 4821", "No, 4821"… Null when it isn't an answer to an offer. */
export function parseOfferReply(
  body: string,
): { accept: boolean; code: string | null } | null {
  const words = body
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0 || words.length > 4) return null;
  const answer = words.find((w) => YES.has(w) || NO.has(w));
  if (!answer) return null;
  return {
    accept: YES.has(answer),
    code: words.find((w) => /^\d{4}$/.test(w)) ?? null,
  };
}

/** "I can't make it", "won't be able to do tomorrow". */
export const cantMakeIt = (body: string): boolean =>
  /\b(can'?t|cannot|can not|won'?t|unable to|not able to|not going to)\b.{0,30}\b(make|do|work|come|cover|manage|be (there|in|able))\b|\b(off sick|calling in sick|need covering?|find cover)\b/i.test(
    body.replace(/\u2019/g, "'"),
  );

/** STOP / START (and the other words carriers treat the same way). */
export function optOutWord(body: string): "stop" | "start" | null {
  const w = body
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(w))
    return "stop";
  if (["START", "UNSTOP", "YESSTART"].includes(w)) return "start";
  return null;
}

/**
 * Whether a text might be about an emergency. Deliberately broad: a false
 * alarm costs one extra "ring 999" reply; a missed one could cost much more.
 */
export function looksLikeEmergency(body: string): boolean {
  return /\b(999|112|111|emergency|ambulance|police|collapsed?|unconscious|not breathing|can['\u2019]?t breathe|cannot breathe|chest pains?|heart attack|chok(?:ing|ed)|unresponsive|on the floor|bleeding|fallen|fell|stroke|seizure|fitting|overdose|attacked|fire|danger|help me)\b/i.test(
    body,
  );
}

/** Put before an answer that didn't start with 999 when it should have, whichever AI wrote it. */
export const RING_999 = "If anyone is in danger or seriously unwell, ring 999 now, then tell someone in the office.";

/** The answer, with 999 first if the question may be about an emergency. Not left to the AI (D102). */
export function safetyFirst(asked: string, answer: string): string {
  if (!looksLikeEmergency(asked)) return answer;
  return /\b999\b/.test(answer.trim().split(/\n\s*\n/)[0]!) ? answer : `${RING_999}\n\n${answer}`;
}

export const EMERGENCY_REPLY =
  "If someone is in danger or seriously unwell, ring 999 now (or NHS 111 for urgent advice). This number can't call for help. We've told the office.";

// ── Twilio ───────────────────────────────────────────────────────────────

export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): string {
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("");
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function validTwilioSignature(
  authToken: string,
  signature: string | null,
  urls: string[],
  params: Record<string, string>,
): boolean {
  if (!signature) return false;
  const given = Buffer.from(signature);
  return urls.some((url) => {
    const expected = Buffer.from(twilioSignature(authToken, url, params));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

/** A reply in Twilio's format (or an empty one). */
export function twiml(message?: string | null): Response {
  const escaped = message?.replace(
    /[<>&'"]/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        '"': "&quot;",
      })[c]!,
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><Response>${escaped ? `<Message>${escaped}</Message>` : ""}</Response>`,
    {
      headers: { "Content-Type": "text/xml; charset=utf-8" },
    },
  );
}

/** WAITING: it's outside 8am to 8pm, so it goes at the next 8am. */
export type TextStatus =
  | "SENT"
  | "FAILED"
  | "NOT_SENT"
  | "NO_CREDIT"
  | "WAITING";

export interface NewText {
  agencyId: string;
  to: string;
  body: string;
  carerId?: string | null;
  offerId?: string | null;
  /** Who in the office wrote it: the answer goes back to them. */
  sentById?: string | null;
  /** It asks for an answer, so it comes from the number, not the name. */
  needsReply?: boolean;
  /** Held overnight, it's no use after this. */
  expiresAt?: Date | null;
}

const TALKING_MS = 7 * 86_400_000;

/** Sends one text now: checks credits, picks the name or the number, and charges once it's gone. */
async function deliver(
  t: Pick<NewText, "agencyId" | "to" | "body" | "needsReply">,
): Promise<{ status: TextStatus; body: string; providerId: string | null }> {
  const bot = await prisma.pushbot.findUnique({
    where: { agencyId: t.agencyId },
    include: { agency: { select: { name: true } } },
  });
  const out = (
    status: TextStatus,
    body = t.body,
    providerId: string | null = null,
  ) => ({ status, body, providerId });
  // A demo (D84) shows what would have gone, and nothing leaves.
  if (await isDemo(t.agencyId)) return out("SENT");
  if (!smsConfigured() || !bot?.enabled || !bot.number) return out("NOT_SENT");
  const refusal = await spent(t.agencyId, "sms_out", textParts(t.body));
  if (refusal) return out("NO_CREDIT");
  const sent = async (from: string, body: string) => {
    const { sid } = await sendSms(from, t.to, body);
    await spend(t.agencyId, "sms_out", textParts(body), sid);
    return out("SENT", body, sid ?? null);
  };
  try {
    // Someone who's been texting us this week is answered from the number they know.
    const name =
      bot.textAs === "name" &&
      !t.needsReply &&
      !wantsReply(t.body) &&
      !(await prisma.smsMessage.findFirst({
        where: {
          agencyId: t.agencyId,
          phone: t.to,
          direction: "IN",
          createdAt: { gte: new Date(Date.now() - TALKING_MS) },
        },
        select: { id: true },
      }))
        ? senderOf(bot.senderId, bot.agency.name)
        : null;
    if (name)
      try {
        return await sent(
          name,
          fromName(t.body, bot.agency.name, displayPhone(bot.number)),
        );
      } catch (error) {
        // Turned down, so nothing went and the number still works. Anything less clear might have been sent.
        if (
          !(error instanceof TwilioError) ||
          error.status < 400 ||
          error.status >= 500
        )
          throw error;
        console.error("sms: name refused", name, error.message);
      }
    return await sent(bot.number, t.body);
  } catch (error) {
    console.error("sms: send failed", error);
    return out("FAILED");
  }
}

/**
 * Texts one person from the organisation's Pushbot, and logs it. Outside 8am
 * to 8pm UK time it waits for the next 8am.
 */
export async function sendText(
  input: NewText,
  now = new Date(),
): Promise<TextStatus> {
  const body = input.body.slice(0, 640);
  const bot = await prisma.pushbot.findUnique({
    where: { agencyId: input.agencyId },
  });
  const hold =
    smsConfigured() && !!bot?.enabled && !!bot.number && !textingHours(now) && !(await isDemo(input.agencyId));
  const result = hold
    ? { status: "WAITING" as const, body, providerId: null }
    : await deliver({ ...input, body });
  await prisma.smsMessage.create({
    data: {
      agencyId: input.agencyId,
      carerId: input.carerId ?? null,
      offerId: input.offerId ?? null,
      direction: "OUT",
      phone: input.to,
      body: result.body,
      status: result.status,
      providerId: result.providerId,
      sentById: input.sentById ?? null,
      needsReply: input.needsReply ?? false,
      dueAt: hold ? nextTextingTime(now) : null,
      expiresAt: input.expiresAt ?? null,
    },
  });
  return result.status;
}

/** Sends the texts held overnight, once it's 8am. Each is claimed first, so it can't go twice. */
export async function sendWaiting(
  now = new Date(),
  agencyId?: string,
): Promise<number> {
  if (!textingHours(now)) return 0;
  const waiting = await prisma.smsMessage.findMany({
    where: { status: "WAITING", dueAt: { lte: now }, agencyId },
    orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
    take: 50,
  });
  let gone = 0;
  for (const t of waiting) {
    const claimed = await prisma.smsMessage.updateMany({
      where: { id: t.id, status: "WAITING" },
      data: { status: "FAILED" },
    });
    if (!claimed.count) continue;
    const stopped = t.carerId
      ? await prisma.carer.findFirst({
          where: { id: t.carerId, smsOptOutAt: { not: null } },
          select: { id: true },
        })
      : null;
    const late = t.expiresAt && t.expiresAt <= now;
    const result =
      stopped || late
        ? { status: "NOT_SENT" as const, body: t.body, providerId: null }
        : await deliver({
            agencyId: t.agencyId,
            to: t.phone,
            body: t.body,
            needsReply: t.needsReply,
          });
    await prisma.smsMessage.update({ where: { id: t.id }, data: result });
    if (result.status === "SENT") gone++;
  }
  return gone;
}
