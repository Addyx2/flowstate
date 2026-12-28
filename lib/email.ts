// Transactional email through Resend (ported from Pleasant). Without
// RESEND_API_KEY nothing is sent and callers show the link to copy instead.

import { isDemo } from "./demo/is";

export interface EmailResult {
  delivered: boolean;
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  /** Who it's sent for: a demo (D84) emails nobody. */
  agencyId?: string;
}): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key || input.to.endsWith(".invalid")) return { delivered: false };
  if (input.agencyId && (await isDemo(input.agencyId)))
    return { delivered: false };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM ?? "Flowstate <no-reply@aultrum.co.uk>",
        to: input.to,
        subject: input.subject,
        text: input.text,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("email: resend refused", res.status);
    return { delivered: res.ok };
  } catch (error) {
    console.error("email: send failed", error);
    return { delivered: false };
  }
}

export function passwordLinkEmail(input: {
  name: string;
  organisation: string;
  url: string;
  invitedBy: string;
}) {
  return {
    subject: `Set up your Flowstate password for ${input.organisation}`,
    text: [
      `Hello ${input.name},`,
      "",
      `${input.invitedBy} has added you to ${input.organisation} on Flowstate.`,
      "Choose your password here (the link works once, for 72 hours):",
      input.url,
      "",
      "After that you can also sign in with Aultrum ID.",
      "",
      "If you weren't expecting this, you can ignore it.",
    ].join("\n"),
  };
}
