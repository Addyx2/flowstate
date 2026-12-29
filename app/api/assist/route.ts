import { z } from "zod";

import { AiError, AiNotSetUp } from "@/lib/ai";
import { AnswerUsed, ChatNotFound, sendMessage, Stopped } from "@/lib/assist-chats";
import { getSessionUser } from "@/lib/auth";
import { CreditsRefused } from "@/lib/credits";
import { isOfficeRole } from "@/lib/permissions";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  conversationId: z.string().min(1).max(64).nullable().optional(),
  message: z.string().trim().max(4000),
  /** Answer the last question again. */
  again: z.boolean().optional(),
  mode: z.enum(["ASSIST", "ASSOCIATE"]).optional(),
}).refine((b) => (b.again ? !!b.conversationId : !!b.message));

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
    return Response.json({ chat: await sendMessage(user, parsed.data.conversationId ?? null, parsed.data.message, undefined, { mode: parsed.data.mode, again: parsed.data.again, signal: request.signal }) });
  } catch (error) {
    if (error instanceof CreditsRefused) return Response.json({ error: error.message }, { status: error.reason === "limit" ? 429 : 402 });
    if (error instanceof Stopped) return Response.json({ error: "Stopped" }, { status: 499 });
    if (error instanceof AnswerUsed) return Response.json({ error: "You've already confirmed a change from that answer. Ask a new question instead." }, { status: 409 });
    if (error instanceof ChatNotFound) return Response.json({ error: "That chat was deleted. Start a new one." }, { status: 404 });
    if (error instanceof AiNotSetUp) {
      console.error("assist: no AI key is set (ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY)");
      return Response.json({ error: NOT_ON }, { status: 503 });
    }
    if (error instanceof AiError) {
      console.error("assist api error", error.message);
      if (error.status === 401 || error.status === 403) return Response.json({ error: NOT_ON }, { status: 503 });
      if (error.status === 429) return Response.json({ error: "Assist is busy. Try again in a minute." }, { status: 429 });
      return Response.json({ error: "Assist couldn't answer just now. Try again." }, { status: 502 });
    }
    console.error("assist failed", error);
    return Response.json({ error: "Assist couldn't answer just now. Try again." }, { status: 500 });
  }
}
