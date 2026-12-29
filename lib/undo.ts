// Undo (D94). Before a change to shifts, runAction keeps what they were like;
// for a day the same person can put them back, all together or not at all.
// It never undoes over someone else's later change, and can't call back a text.
import type { CancelledBy, Prisma, ShiftStatus } from "@prisma/client";

import { prisma } from "./db";
import { fmtRange, fullName } from "./format";
import { complianceGate } from "./qualifiers";
import type { Result } from "./shifts";

export const UNDO_HOURS = 24;

interface Was {
  id: string;
  carerId: string | null;
  status: ShiftStatus;
  startAt: string;
  endAt: string;
  cancelledBy: CancelledBy | null;
  rotaStartAt: string | null;
  rotaEndAt: string | null;
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

export async function snapshot(agencyId: string, ids: string[]): Promise<Was[]> {
  const rows = await prisma.shift.findMany({ where: { agencyId, id: { in: ids } }, orderBy: { id: "asc" } });
  return rows.map((s) => ({ id: s.id, carerId: s.carerId, status: s.status, startAt: iso(s.startAt)!, endAt: iso(s.endAt)!, cancelledBy: s.cancelledBy, rotaStartAt: iso(s.rotaStartAt), rotaEndAt: iso(s.rotaEndAt) }));
}

/** Keeps the way back, when there is one. */
export async function keepUndo(user: { id: string; agencyId: string }, title: string, before: Was[], startedAt: Date, requestId?: string): Promise<string | undefined> {
  try {
    const now = new Map((await snapshot(user.agencyId, before.map((b) => b.id))).map((s) => [s.id, s]));
    const changed = before.filter((b) => now.has(b.id) && JSON.stringify(b) !== JSON.stringify(now.get(b.id)));
    if (!changed.length && !requestId) return undefined;
    // An agency worker's booking, or a visit that has happened, isn't ours to put back.
    if (changed.some((b) => b.status === "SUPPLIED" || b.status === "COMPLETED")) return undefined;
    const row = await prisma.changeUndo.create({
      data: { agencyId: user.agencyId, userId: user.id, title: title.slice(0, 1000), before: changed as unknown as Prisma.InputJsonValue, after: changed.map((b) => now.get(b.id)) as unknown as Prisma.InputJsonValue, requestId, startedAt },
    });
    return row.id;
  } catch (error) {
    console.error("undo: not kept", error);
    return undefined;
  }
}

export const usable = (user: { id: string; agencyId: string }, now = new Date()): Prisma.ChangeUndoWhereInput => ({
  agencyId: user.agencyId,
  userId: user.id,
  usedAt: null,
  createdAt: { gte: new Date(+now - UNDO_HOURS * 3_600_000) },
});

class Changed extends Error {}

export async function undoChange(user: { id: string; agencyId: string }, id: string, now = new Date()): Promise<Result> {
  const u = await prisma.changeUndo.findFirst({ where: { id, ...usable(user, now) } });
  if (!u) return { ok: false, error: "That can't be undone any more" };
  const before = u.before as unknown as Was[];
  const after = u.after as unknown as Was[];
  const ids = before.map((b) => b.id);
  for (const b of before) {
    if (new Date(b.endAt) < now) return { ok: false, error: "One of those visits has already happened, so it can't be undone" };
    if (!b.carerId || b.status !== "BOOKED") continue;
    const gate = await complianceGate(user.agencyId, b.carerId, now);
    if (gate) return { ok: false, error: `Can't undo: ${gate}` };
    const clash = await prisma.shift.findFirst({
      where: { carerId: b.carerId, id: { notIn: ids }, status: { in: ["BOOKED", "COMPLETED"] }, startAt: { lt: new Date(b.endAt) }, endAt: { gt: new Date(b.startAt) } },
      include: { package: true, carer: true },
    });
    if (clash) return { ok: false, error: `Can't undo: ${fullName(clash.carer!)} is now booked ${fmtRange(clash.startAt, clash.endAt)} at ${clash.package.name}` };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.changeUndo.updateMany({ where: { id, usedAt: null }, data: { usedAt: now } });
      if (!claimed.count) throw new Changed();
      for (const [i, b] of before.entries()) {
        const a = after[i]!;
        // Only if it's still as this change left it.
        const { count } = await tx.shift.updateMany({
          where: { id: b.id, agencyId: user.agencyId, carerId: a.carerId, status: a.status, startAt: a.startAt, endAt: a.endAt, checkInAt: null },
          data: { carerId: b.carerId, status: b.status, startAt: b.startAt, endAt: b.endAt, cancelledBy: b.cancelledBy, rotaStartAt: b.rotaStartAt, rotaEndAt: b.rotaEndAt },
        });
        if (!count) throw new Changed();
        // A carer's own cancellation counted against them; it no longer happened.
        if (b.carerId && a.status === "CANCELLED" && a.cancelledBy === "CARER") {
          const s = await tx.signal.findFirst({ where: { agencyId: user.agencyId, kind: "NO_SHOW", carerId: b.carerId, at: { gte: u.startedAt, lte: u.createdAt } } });
          if (s) await tx.signal.delete({ where: { id: s.id } });
        }
      }
      // The log keeps what stood, not what was taken back.
      await tx.decision.deleteMany({ where: { shiftId: { in: ids }, createdAt: { gte: u.startedAt } } });
      await tx.decision.updateMany({ where: { shiftId: { in: ids }, endedAt: { gte: u.startedAt } }, data: { endedAt: null, endedHow: null } });
      if (u.requestId) await tx.shiftRequest.deleteMany({ where: { id: u.requestId, agencyId: user.agencyId } });
    });
  } catch (error) {
    if (error instanceof Changed) return { ok: false, error: "Someone has changed one of those shifts since, so nothing was undone" };
    throw error;
  }
  return { ok: true, message: `Undone. ${before.length === 1 ? "The shift is" : `${before.length} shifts are`} back as before. Any text already sent still stands, so tell the carers` };
}

export const pruneUndo = (now = new Date()) => prisma.changeUndo.deleteMany({ where: { createdAt: { lt: new Date(+now - 2 * UNDO_HOURS * 3_600_000) } } });
