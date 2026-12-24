import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import { ChatNotFound, sendMessage } from "@/lib/assist-chats";
import { getSessionUser } from "@/lib/auth";
import { CreditsRefused } from "@/lib/credits";
import { isOfficeRole } from "@/lib/permissions";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  conversationId: z.string().min(1).max(64).nullable().optional(),
  message: z.string().trim().min(1).max(4000),
  mode: z.enum(["ASSIST", "ASSOCIATE"]).optional(),
});

/**
 * POST /api/assist {conversationId?, message, mode?}: the next turn of a saved chat
 * (a new one without an id). The server holds the history (D33). Changes come
 * back as proposals to confirm. Returns { chat }.
 */
/** The cause goes to the server log; the person just needs to know it isn't them. */
const NOT_ON = "This isn't switched on yet. Ask whoever set up Flowstate for you. Your message is still in the box.";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !isOfficeRole(user.role)) return Response.json({ error: "Sign in again" }, { status: 401 });
  if (!(await allow(`assist:${user.id}`, 60, 60 * 60))) return Response.json({ error: "You've asked Assist a lot this hour. Try again shortly." }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    return Response.json({ chat: await sendMessage(user, parsed.data.conversationId ?? null, parsed.data.message, undefined, { mode: parsed.data.mode }) });
  } catch (error) {
    if (error instanceof CreditsRefused) return Response.json({ error: error.message }, { status: error.reason === "limit" ? 429 : 402 });
    if (error instanceof ChatNotFound) return Response.json({ error: "That chat was deleted. Start a new one." }, { status: 404 });
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("assist: ANTHROPIC_API_KEY is wrong");
      return Response.json({ error: NOT_ON }, { status: 503 });
    }
    if (error instanceof Anthropic.RateLimitError) return Response.json({ error: "Assist is busy. Try again in a minute." }, { status: 429 });
    if (error instanceof Anthropic.APIError) {
      console.error("assist api error", error.status, error.message);
      return Response.json({ error: "Assist couldn't answer just now. Try again." }, { status: 502 });
    }
    // Raised before any request when no credential is configured.
    if (error instanceof Anthropic.AnthropicError) {
      console.error("assist: ANTHROPIC_API_KEY is not set");
      return Response.json({ error: NOT_ON }, { status: 503 });
    }
    console.error("assist failed", error);
    return Response.json({ error: "Assist couldn't answer just now. Try again." }, { status: 500 });
  }
}
