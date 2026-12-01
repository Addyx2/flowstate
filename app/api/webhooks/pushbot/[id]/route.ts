import { handleInbound, maybeTick } from "@/lib/pushbots";
import { allow } from "@/lib/rate-limit";
import { twiml, validTwilioSignature } from "@/lib/sms";
import { absoluteUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

/**
 * Twilio calls this when someone texts an organisation's Pushbot number (D36).
 * Only requests signed with Flowstate's Twilio auth token are accepted, so a
 * "YES" can't be faked. The reply goes straight back in the response.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return new Response("Texting isn't set up", { status: 503 });
  const { id } = await params;
  const form = await request.formData();
  const fields = Object.fromEntries([...form].map(([k, v]) => [k, String(v)]));
  const path = `/api/webhooks/pushbot/${id}`;
  const urls = [...new Set([request.url, await absoluteUrl(path)])];
  if (!validTwilioSignature(token, request.headers.get("x-twilio-signature"), urls, fields)) return new Response("Forbidden", { status: 403 });
  if (!(await allow(`pushbot-in:${fields.From ?? "?"}`, 30, 3600))) return twiml();
  const reply = await handleInbound(id, fields.From ?? "", fields.Body ?? "", fields.MessageSid ?? null);
  await maybeTick();
  return twiml(reply);
}
