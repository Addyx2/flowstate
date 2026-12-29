// Who a change to a shift affects, and a text ready for each of them (D89).
// Nothing is sent from here: the office reads it, changes it if they like, and
// sends it with the same action as any other text (text_carer).
import type { Prisma } from "@prisma/client";

import { prisma } from "./db";
import { isDemo } from "./demo/is";
import { fmtDay, fmtTime, fullName } from "./format";
import { smsConfigured, toE164 } from "./sms";
import { nextTextingTime } from "./time";

const include = { package: true, carer: true } satisfies Prisma.ShiftInclude;
export type ShiftNow = Prisma.ShiftGetPayload<{ include: typeof include }>;

export const readShift = (agencyId: string, id: string): Promise<ShiftNow | null> =>
  prisma.shift.findFirst({ where: { id, agencyId }, include });

export interface DraftText {
  carerId: string;
  name: string;
  message: string;
  /** Why they can't be texted, so someone rings instead. */
  problem?: string;
}

// "to", not a dash: a dash can double what a text costs.
const when = (s: ShiftNow) => `${fmtDay(s.startAt)}, ${fmtTime(s.startAt)} to ${fmtTime(s.endAt)}`;
const at = (s: ShiftNow) => ` at ${s.package.name}`;
const end = (text: string) => (text.endsWith(".") ? text : `${text}.`);
const booked = (s: ShiftNow) => s.status === "BOOKED" && !!s.carerId;

/** What each carer needs telling, in words. Nothing when nothing changed for them. */
export function draftsFor(before: ShiftNow, after: ShiftNow, now = new Date()): { carer: NonNullable<ShiftNow["carer"]>; message: string; before: Date }[] {
  const was = booked(before);
  const is = booked(after);
  const same = was && is && before.carerId === after.carerId;
  const out: ReturnType<typeof draftsFor> = [];
  if (same) {
    if (+before.startAt === +after.startAt && +before.endAt === +after.endAt) return [];
    const first = before.startAt < after.startAt ? before.startAt : after.startAt;
    if (after.endAt > now)
      out.push({ carer: after.carer!, message: `your shift${at(before)} on ${when(before)}, is now ${when(after)}. Reply if you can't make it.`, before: first });
    return out;
  }
  if (is && after.endAt > now) out.push({ carer: after.carer!, message: `you're booked ${when(after)}, ${end(at(after).trim())} Reply if you can't make it.`, before: after.startAt });
  if (was && before.endAt > now)
    out.push({
      carer: before.carer!,
      message: after.status === "CANCELLED" ? `your shift ${when(before)}, ${at(before).trim()} has been cancelled.` : `you're no longer booked ${when(before)}, ${end(at(before).trim())}`,
      before: before.startAt,
    });
  return out;
}

/** Why someone can't be texted before a time, in words. Undefined when they can. */
export async function problemFor(agencyId: string, now = new Date()) {
  const [demo, bot] = await Promise.all([isDemo(agencyId), prisma.pushbot.findUnique({ where: { agencyId } })]);
  const ready = demo || (smsConfigured() && !!bot?.enabled && !!bot.number);
  return (carer: { phone: string | null; smsOptOutAt: Date | null }, by: Date | null): string | undefined =>
    !ready
      ? "texting isn't set up yet"
      : !toE164(carer.phone)
        ? "they have no mobile number"
        : carer.smsOptOutAt
          ? "they've turned texts off"
          : !demo && by && nextTextingTime(now) >= by && by > now
            ? "texts only go out from 8am, after this shift starts"
            : undefined;
}

/** The same, with why anyone can't be texted. */
export async function shiftTexts(agencyId: string, before: ShiftNow | null, after: ShiftNow | null, now = new Date()): Promise<DraftText[]> {
  if (!before || !after) return [];
  const drafts = draftsFor(before, after, now);
  if (!drafts.length) return [];
  const problem = await problemFor(agencyId, now);
  return drafts.map(({ carer, message, before: by }) => ({ carerId: carer.id, name: fullName(carer), message, problem: problem(carer, by) }));
}
