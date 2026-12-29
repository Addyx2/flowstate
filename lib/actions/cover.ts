import { z } from "zod";

import { awayRange, MAX_PLAN } from "../cover";
import { prisma } from "../db";
import { fmtRange, fullName } from "../format";
import { bookShift, unassignShift } from "../shifts";
import { undoChange, usable } from "../undo";
import { day, id, type Action } from "./action";

const moves = z.array(z.object({ shiftId: id, to: id }).strict()).min(1, "There's nothing in the plan").max(MAX_PLAN);
type Move = { shiftId: string; to: string };

export const coverActions: Record<string, Action> = {
  cover_shifts: {
    description:
      "carry out a whole cover plan in one go: move or book several shifts at once. Get the plan from plan_cover first. moves has one entry for each shift: to is the carer's id, or 'open' to leave it with nobody. When a carer can't work, also give awayCarerId and the days from and to (YYYY-MM-DD), so they're marked away. Never say why they can't work.",
    input: z.object({ moves, awayCarerId: id.optional(), from: day.optional(), to: day.optional() }),
    audit: "shift.cover",
    target: "Shift",
    shifts: (i) => (i.moves as Move[]).map((m) => m.shiftId),
    describe: async (i, { user }) => {
      const list = i.moves as Move[];
      const [shifts, carers, away] = await Promise.all([
        prisma.shift.findMany({ where: { agencyId: user.agencyId, id: { in: list.map((m) => m.shiftId) } }, include: { package: true } }),
        prisma.carer.findMany({ where: { agencyId: user.agencyId, id: { in: list.map((m) => m.to) } } }),
        i.awayCarerId ? prisma.carer.findFirst({ where: { id: i.awayCarerId, agencyId: user.agencyId } }) : null,
      ]);
      if (i.awayCarerId && (!away || !i.from || !i.to || !awayRange(i.from, i.to))) return null;
      const lines = list.map((m) => {
        const s = shifts.find((x) => x.id === m.shiftId);
        const c = carers.find((x) => x.id === m.to);
        return s && (c || m.to === "open") ? `${fmtRange(s.startAt, s.endAt)} at ${s.package.name}: ${c ? fullName(c) : "left open"}` : null;
      });
      if (lines.includes(null)) return null;
      return [away ? `Mark ${fullName(away)} away ${i.from} to ${i.to}, and cover their visits` : `Book ${list.length} shift${list.length === 1 ? "" : "s"}`, ...lines].join("\n");
    },
    run: async (i, { user, via }) => {
      const list = i.moves as Move[];
      const range = i.awayCarerId ? (i.from && i.to ? awayRange(i.from, i.to) : null) : undefined;
      if (range === null) return { ok: false, error: "Check the dates: up to a month at a time" };
      const away = i.awayCarerId ? await prisma.carer.findFirst({ where: { id: i.awayCarerId, agencyId: user.agencyId } }) : null;
      if (i.awayCarerId && !away) return { ok: false, error: "Carer not found" };
      const problems: string[] = [];
      let done = 0;
      let open = 0;
      for (const m of list) {
        const s = await prisma.shift.findFirst({ where: { id: m.shiftId, agencyId: user.agencyId }, include: { package: true } });
        const label = s ? `${fmtRange(s.startAt, s.endAt)} at ${s.package.name}` : "A shift";
        // Only as the plan saw it: still with the carer who's away, or still open.
        const same = s && !s.checkInAt && (away ? s.carerId === away.id && s.status === "BOOKED" : s.status === "OPEN");
        if (!same) {
          problems.push(`${label} had changed, so it was left alone`);
          continue;
        }
        const r = m.to === "open" ? (away ? await unassignShift(user.agencyId, s.id) : { ok: true as const, message: "" }) : m.to === away?.id ? { ok: false as const, error: "that's the carer who can't work" } : await bookShift(user.agencyId, s.id, m.to, { via });
        if (r.ok) m.to === "open" ? open++ : done++;
        else {
          problems.push(`${label}: ${r.error}`);
          if (away) await unassignShift(user.agencyId, s.id);
          open++;
        }
      }
      // Marked away, with no reason kept, so nothing suggests them meanwhile.
      const request = away
        ? await prisma.shiftRequest.create({ data: { agencyId: user.agencyId, carerId: away.id, kind: "TIME_OFF", ...range!, note: "Added with a cover plan", status: "APPROVED", decidedById: user.id, decidedAt: new Date() } })
        : null;
      if (!done && !open && !away) return { ok: false, error: problems.join(". ") || "Nothing changed" };
      return {
        ok: true,
        id: list[0]!.shiftId,
        requestId: request?.id,
        message: [`${done} of ${list.length} shift${list.length === 1 ? "" : "s"} covered`, away ? `${fullName(away)} is marked away` : "", open ? `${open} still open` : "", ...problems].filter(Boolean).join(". "),
      };
    },
  },
  undo_change: {
    description: "undo a change just made.",
    input: z.object({ undoId: id }),
    audit: "shift.undo",
    target: "Shift",
    hidden: true,
    describe: async (i, { user }) => {
      const u = await prisma.changeUndo.findFirst({ where: { id: i.undoId, ...usable(user) } });
      return u ? `Undo: ${u.title}` : null;
    },
    run: async (i, { user }) => undoChange(user, i.undoId),
  },
};
