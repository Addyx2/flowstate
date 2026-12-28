// Texting for Pushbots (D36): numbers, Twilio, and reading replies.
// Twilio is used when TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set and the
// organisation's Pushbot has a number; otherwise each text is recorded as
// NOT_SENT, so the page shows exactly what would have gone out.
import { createHmac, timingSafeEqual } from "node:crypto";

import { spend, spent, textParts } from "./credits";
import { prisma } from "./db";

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
  return /\b(999|112|111|emergency|ambulance|police|collapsed?|unconscious|not breathing|can'?t breathe|cannot breathe|chest pain|bleeding|fallen|fell|stroke|seizure|fitting|overdose|attacked|fire|danger|help me)\b/i.test(
    body,
  );
}

export const EMERGENCY_REPLY =
  "If someone is in danger or seriously unwell, ring 999 now (or NHS 111 for urgent advice). This number can't call for help. We've told the office.";

// ── Twilio ───────────────────────────────────────────────────────────────

export function smsConfigured(): boolean {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
}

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

export type TextStatus = "SENT" | "FAILED" | "NOT_SENT" | "NO_CREDIT";

/** Texts one person from the organisation's Pushbot, and logs it. */
export async function sendText(input: {
  agencyId: string;
  to: string;
  body: string;
  carerId?: string | null;
  offerId?: string | null;
}): Promise<TextStatus> {
  const bot = await prisma.pushbot.findUnique({
    where: { agencyId: input.agencyId },
  });
  const body = input.body.slice(0, 640);
  let status: TextStatus = "NOT_SENT";
  let providerId: string | null = null;
  // Each text spends from the organisation's credits, within today's limit (D65).
  const refusal =
    smsConfigured() && bot?.enabled && bot.number
      ? await spent(input.agencyId, "sms_out", textParts(body))
      : null;
  if (refusal) {
    status = "NO_CREDIT";
    console.log(
      JSON.stringify({
        event: "sms_not_sent",
        agencyId: input.agencyId,
        reason: refusal.reason,
      }),
    );
  } else if (smsConfigured() && bot?.enabled && bot.number) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID!;
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: input.to,
            From: bot.number,
            Body: body,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
      };
      status = res.ok ? "SENT" : "FAILED";
      providerId = json.sid ?? null;
      if (res.ok)
        await spend(
          input.agencyId,
          "sms_out",
          textParts(body),
          json.sid ?? undefined,
        );
      else console.error("sms: twilio refused", res.status, json.message);
    } catch (error) {
      console.error("sms: send failed", error);
      status = "FAILED";
    }
  }
  await prisma.smsMessage.create({
    data: {
      agencyId: input.agencyId,
      carerId: input.carerId ?? null,
      offerId: input.offerId ?? null,
      direction: "OUT",
      phone: input.to,
      body,
      status,
      providerId,
    },
  });
  return status;
}
