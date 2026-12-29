// Saved Assist chats (D33). Each chat is private to the person who started
// it. The server holds the history: the browser sends only the next message,
// so earlier turns can't be rewritten from outside. A proposed change's state
// is read from its AssistAction, so it never goes stale.
import { prisma } from "./db";
import type { Provider } from "./ai";
import { MAX_HISTORY, runAssist } from "./assist";
import { CreditsRefused, spend, spent } from "./credits";
import { notesForPersona } from "./memory";
import { usable } from "./undo";

/** The person's own rules (Associate directives), which Assist follows in their chats. */
export async function userRules(userId: string): Promise<string[]> {
  const rules = await prisma.directive.findMany({
    where: { userId, kind: "RULE" },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  return rules.map((r) => r.text);
}

export const KEEP_DAYS = 90;
const MAX_STORED_TURNS = 200;

interface StoredTurn {
  role: "user" | "assistant";
  text: string;
  /** AssistAction ids proposed in this turn. */
  proposals?: string[];
}

export type ProposalState = "pending" | "done" | "declined" | "failed";

export type ChatMode = "ASSIST" | "ASSOCIATE";
export const chatMode = (m: string | null | undefined): ChatMode =>
  m === "ASSOCIATE" ? "ASSOCIATE" : "ASSIST";

export interface ChatView {
  id: string;
  title: string;
  mode: ChatMode;
  pinned: boolean;
  turns: {
    role: "user" | "assistant";
    text: string;
    proposals?: {
      id: string;
      summary: string;
      state: ProposalState;
      note?: string;
      /** Set while it can still be undone (D94). */
      undoId?: string;
    }[];
  }[];
}

export interface ChatSummary {
  id: string;
  title: string;
  mode: string;
  pinned: boolean;
  updatedAt: Date;
}

type Owner = { id: string; agencyId: string };

export class ChatNotFound extends Error {}
/** A change from that answer was already confirmed. */
export class AnswerUsed extends Error {}
/** They pressed Stop. */
export class Stopped extends Error {}

function stored(turns: unknown): StoredTurn[] {
  return Array.isArray(turns)
    ? (turns as StoredTurn[]).filter(
        (t) =>
          (t?.role === "user" || t?.role === "assistant") &&
          typeof t.text === "string",
      )
    : [];
}

export function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 60
    ? `${line.slice(0, 57).trimEnd()}…`
    : line || "New chat";
}

/** The person's chats, pinned first then most recent. Chats unused for KEEP_DAYS are deleted first. */
export async function listChats(
  user: Owner,
  now = new Date(),
  opts: { mode?: ChatMode; take?: number } = {},
): Promise<ChatSummary[]> {
  await prisma.assistConversation.deleteMany({
    where: {
      userId: user.id,
      updatedAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) },
    },
  });
  return prisma.assistConversation.findMany({
    where: {
      userId: user.id,
      agencyId: user.agencyId,
      ...(opts.mode ? { mode: opts.mode } : {}),
    },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      title: true,
      mode: true,
      pinned: true,
      updatedAt: true,
    },
    take: opts.take ?? 100,
  });
}

/** One chat, with each proposal's current state. Null if it isn't this person's. */
export async function chatView(
  user: Owner,
  id: string,
): Promise<ChatView | null> {
  const chat = await prisma.assistConversation.findFirst({
    where: { id, userId: user.id, agencyId: user.agencyId },
  });
  if (!chat) return null;
  const turns = stored(chat.turns);
  const ids = turns.flatMap((t) => t.proposals ?? []);
  const actions = ids.length
    ? await prisma.assistAction.findMany({
        where: { id: { in: ids }, userId: user.id },
      })
    : [];
  const byId = new Map(actions.map((a) => [a.id, a]));
  const undoIds = actions.flatMap((a) => a.undoId ?? []);
  const canUndo = new Set(
    undoIds.length
      ? (
          await prisma.changeUndo.findMany({
            where: { id: { in: undoIds }, ...usable(user) },
            select: { id: true },
          })
        ).map((u) => u.id)
      : [],
  );
  return {
    id: chat.id,
    title: chat.title,
    mode: chatMode(chat.mode),
    pinned: chat.pinned,
    turns: turns.map((t) => ({
      role: t.role,
      text: t.text,
      ...(t.proposals?.length
        ? {
            proposals: t.proposals.flatMap((pid) => {
              const a = byId.get(pid);
              if (!a) return [];
              const state: ProposalState =
                a.status === "DONE"
                  ? "done"
                  : a.status === "DECLINED"
                    ? "declined"
                    : a.status === "FAILED"
                      ? "failed"
                      : "pending";
              const note =
                state === "declined"
                  ? "Declined. Nothing changed."
                  : (a.result ?? undefined);
              return [
                {
                  id: a.id,
                  summary: a.summary,
                  state,
                  ...(note ? { note } : {}),
                  ...(a.undoId && canUndo.has(a.undoId)
                    ? { undoId: a.undoId }
                    : {}),
                },
              ];
            }),
          }
        : {}),
    })),
  };
}

/**
 * Sends the next message: in an existing chat, or a new one when id is null.
 * Nothing is saved if Assist fails, so a chat never holds an unanswered question.
 */
export async function sendMessage(
  user: Owner,
  id: string | null,
  text: string,
  providers?: Provider[],
  opts: {
    readOnly?: boolean;
    title?: string;
    mode?: ChatMode;
    /** Answer the last question again, in place of the last answer. */
    again?: boolean;
    /** Set when the person pressed Stop: nothing is saved. */
    signal?: AbortSignal;
  } = {},
): Promise<ChatView> {
  const existing = id
    ? await prisma.assistConversation.findFirst({
        where: { id, userId: user.id, agencyId: user.agencyId },
      })
    : null;
  if (id && !existing) throw new ChatNotFound();
  let turns = stored(existing?.turns);
  let message = text.trim().slice(0, 4000);
  if (opts.again) {
    const last = turns.at(-2);
    if (!last || last.role !== "user") throw new ChatNotFound();
    // A change already confirmed from that answer stays in the chat, so it isn't answered over.
    const ids = turns.at(-1)?.proposals ?? [];
    if (
      ids.length &&
      (await prisma.assistAction.count({
        where: { id: { in: ids }, status: { in: ["DONE", "RUNNING"] } },
      }))
    )
      throw new AnswerUsed();
    message = last.text;
    turns = turns.slice(0, -2);
  }
  // An odd count, ending with this question, so the history starts with a question too.
  const history = [
    ...turns.map((t) => ({ role: t.role, text: t.text })),
    { role: "user" as const, text: message },
  ].slice(-(MAX_HISTORY - 1));

  // Each answer spends from the organisation's credits, within today's limits (D65).
  const refusal = await spent(user.agencyId, "assist_turn", 1, user.id);
  if (refusal) throw new CreditsRefused(refusal.reason, refusal.message);
  const reply = await runAssist(user.agencyId, user.id, history, providers, {
    readOnly: opts.readOnly,
    rules: await userRules(user.id),
    notes: await notesForPersona(user.agencyId),
    associate:
      (existing ? chatMode(existing.mode) : (opts.mode ?? "ASSIST")) ===
      "ASSOCIATE",
  });
  await spend(user.agencyId, "assist_turn", 1, undefined, user.id);
  if (opts.signal?.aborted) {
    await prisma.assistAction.deleteMany({
      where: { id: { in: reply.proposals.map((p) => p.id) }, status: "PROPOSED" },
    });
    throw new Stopped();
  }
  const answer: StoredTurn = {
    role: "assistant",
    text: reply.text,
    ...(reply.proposals.length
      ? { proposals: reply.proposals.map((p) => p.id) }
      : {}),
  };
  const next: StoredTurn[] = [
    ...turns,
    { role: "user", text: message } satisfies StoredTurn,
    answer,
  ].slice(-MAX_STORED_TURNS);

  const chat = existing
    ? await prisma.assistConversation.update({
        where: { id: existing.id },
        data: { turns: next as object[] },
      })
    : await prisma.assistConversation.create({
        data: {
          agencyId: user.agencyId,
          userId: user.id,
          title: opts.title ?? titleFrom(message),
          mode: opts.mode ?? "ASSIST",
          turns: next as object[],
        },
      });
  if (reply.proposals.length) {
    await prisma.assistAction.updateMany({
      where: { id: { in: reply.proposals.map((p) => p.id) }, userId: user.id },
      data: { conversationId: chat.id },
    });
  }
  return (await chatView(user, chat.id))!;
}

export async function renameChat(
  user: Owner,
  id: string,
  title: string,
): Promise<boolean> {
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!clean) return false;
  const { count } = await prisma.assistConversation.updateMany({
    where: { id, userId: user.id },
    data: { title: clean },
  });
  return count > 0;
}

export async function pinChat(
  user: Owner,
  id: string,
  pinned: boolean,
): Promise<boolean> {
  const { count } = await prisma.assistConversation.updateMany({
    where: { id, userId: user.id },
    data: { pinned },
  });
  return count > 0;
}

export async function deleteChat(user: Owner, id: string): Promise<boolean> {
  const { count } = await prisma.assistConversation.deleteMany({
    where: { id, userId: user.id },
  });
  return count > 0;
}
