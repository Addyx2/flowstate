// Deletes what Flowstate no longer needs (D106). Runs once a day with the bank
// holidays job, for every organisation, whether or not anyone signs in.
// The privacy notice promises these limits: change them together.
import { KEEP_DAYS as KEEP_CHAT_DAYS } from "./assist-chats";
import { prisma } from "./db";
import { pruneDecisions } from "./decisions";
import { KEEP_TEXT_DAYS } from "./pushbots";
import { pruneUndo } from "./undo";

/** Sign-in records, and the internet address kept with any other change. */
export const KEEP_SIGN_IN_DAYS = 365;
/** A file checked but never imported. An imported one is cleared straight away. */
const KEEP_UNUSED_IMPORT_DAYS = 1;
/** Counters for too many attempts: no window is longer than a day. */
const KEEP_COUNTER_DAYS = 30;

/** Everything past its limit. With `agencyId`, only that organisation's own records. */
export async function cleanUp(now = new Date(), agencyId?: string) {
  const before = (days: number) => ({ lt: new Date(+now - days * 86_400_000) });
  const own = agencyId ? { agencyId } : {};

  const chats = await prisma.assistConversation.deleteMany({ where: { ...own, updatedAt: before(KEEP_CHAT_DAYS) } });
  // What Persona proposed goes with its chat; a chat still in use keeps its own.
  const old = await prisma.assistAction.findMany({ where: { ...own, createdAt: before(KEEP_CHAT_DAYS) }, select: { id: true, conversationId: true } });
  const inUse = new Set(
    (await prisma.assistConversation.findMany({ where: { id: { in: [...new Set(old.flatMap((a) => a.conversationId ?? []))] } }, select: { id: true } })).map((c) => c.id),
  );
  const proposals = await prisma.assistAction.deleteMany({ where: { id: { in: old.filter((a) => !a.conversationId || !inUse.has(a.conversationId)).map((a) => a.id) } } });

  const imports = await prisma.importSession.deleteMany({ where: { ...own, status: "CHECKED", createdAt: before(KEEP_UNUSED_IMPORT_DAYS) } });
  const texts = await prisma.smsMessage.deleteMany({ where: { ...own, createdAt: before(KEEP_TEXT_DAYS) } });
  const signIns = await prisma.auditEvent.deleteMany({ where: { ...own, action: { startsWith: "auth." }, createdAt: before(KEEP_SIGN_IN_DAYS) } });
  // Other changes stay in the audit log, without the address they came from.
  const addresses = await prisma.auditEvent.updateMany({ where: { ...own, ip: { not: null }, createdAt: before(KEEP_SIGN_IN_DAYS) }, data: { ip: null } });

  if (!agencyId) {
    await prisma.rateLimit.deleteMany({ where: { windowStart: before(KEEP_COUNTER_DAYS) } });
    await pruneDecisions(now);
    await pruneUndo(now);
  }
  return { chats: chats.count, proposals: proposals.count, imports: imports.count, texts: texts.count, signIns: signIns.count, addresses: addresses.count };
}
