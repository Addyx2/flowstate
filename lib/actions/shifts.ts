import { z } from "zod";

import { prisma } from "../db";
import { fmtRange, fullName } from "../format";
import {
  bookShift,
  cancelShift,
  createShift,
  decideRequest,
  generateFromRota,
  moveShift,
  unassignShift,
} from "../shifts";
import { addDays, londonMonday, londonTime } from "../time";
import { day, hhmm, id, type Action } from "./action";

const shiftOf = (agencyId: string, sid: string) =>
  prisma.shift.findFirst({
    where: { id: sid, agencyId },
    include: { package: true, carer: true },
  });
const carerOf = (agencyId: string, cid: string) =>
  prisma.carer.findFirst({ where: { id: cid, agencyId } });

export const shiftActions: Record<string, Action> = {
  book_shift: {
    description: "book a carer onto a shift.",
    input: z.object({ shiftId: id, carerId: id }),
    audit: "shift.book",
    target: "Shift",
    shifts: (i) => [i.shiftId],
    describe: async (i, { user }) => {
      const [s, c] = await Promise.all([
        shiftOf(user.agencyId, i.shiftId),
        carerOf(user.agencyId, i.carerId),
      ]);
      return s && c
        ? `Book ${fullName(c)} on ${fmtRange(s.startAt, s.endAt)} at ${s.package.name}`
        : null;
    },
    run: async (i, { user, via }) => {
      const r = await bookShift(user.agencyId, i.shiftId, i.carerId, { via });
      return r.ok ? { ...r, id: i.shiftId } : r;
    },
  },
  unassign_shift: {
    description: "take the carer off a booked shift, so it's open again.",
    input: z.object({ shiftId: id }),
    audit: "shift.unassign",
    target: "Shift",
    shifts: (i) => [i.shiftId],
    describe: async (i, { user }) => {
      const s = await shiftOf(user.agencyId, i.shiftId);
      return s?.carer
        ? `Take ${fullName(s.carer)} off ${fmtRange(s.startAt, s.endAt)} at ${s.package.name}, leaving it open`
        : null;
    },
    run: async (i, { user }) => {
      const r = await unassignShift(user.agencyId, i.shiftId);
      return r.ok ? { ...r, id: i.shiftId } : r;
    },
  },
  move_shift: {
    description:
      "change a shift's day or times, and optionally who is on it. date YYYY-MM-DD, times HH:MM (24h, UK time). An end before the start is the next day. Leave carerId out to keep whoever is on it, or 'open' to leave it open.",
    input: z.object({
      shiftId: id,
      date: day,
      start: hhmm("Enter a start time"),
      end: hhmm("Enter an end time"),
      carerId: id.optional(),
    }),
    audit: "shift.move",
    target: "Shift",
    shifts: (i) => [i.shiftId],
    describe: async (i, { user }) => {
      const [s, c] = await Promise.all([
        shiftOf(user.agencyId, i.shiftId),
        i.carerId && i.carerId !== "open"
          ? carerOf(user.agencyId, i.carerId)
          : null,
      ]);
      if (!s || (i.carerId && i.carerId !== "open" && !c)) return null;
      const who = c
        ? ` and give it to ${fullName(c)}`
        : i.carerId === "open"
          ? " and leave it open"
          : s.carer
            ? `, still with ${fullName(s.carer)}`
            : "";
      return `Move ${fmtRange(s.startAt, s.endAt)} at ${s.package.name} to ${i.date} ${i.start}–${i.end}${who}`;
    },
    run: async (i, { user, via }) => {
      const startAt = londonTime(i.date, i.start);
      const endAt = londonTime(
        i.end <= i.start ? addDays(i.date, 1) : i.date,
        i.end,
      );
      if (!startAt || !endAt)
        return { ok: false, error: "Check the date and times" };
      const r = await moveShift(user.agencyId, i.shiftId, {
        startAt,
        endAt,
        carerId: i.carerId === "open" ? null : i.carerId,
      }, undefined, via);
      return r.ok ? { ...r, id: i.shiftId } : r;
    },
  },
  cancel_shift: {
    description: "cancel a shift. by is who cancelled it.",
    input: z.object({
      shiftId: id,
      by: z.enum(["AGENCY", "CLIENT", "CARER"]),
    }),
    audit: "shift.cancel",
    target: "Shift",
    shifts: (i) => [i.shiftId],
    describe: async (i, { user }) => {
      const s = await shiftOf(user.agencyId, i.shiftId);
      return s
        ? `Cancel ${fmtRange(s.startAt, s.endAt)} at ${s.package.name} (cancelled by ${i.by.toLowerCase()})`
        : null;
    },
    run: async (i, { user }) => {
      const r = await cancelShift(user.agencyId, i.shiftId, i.by);
      return r.ok ? { ...r, id: i.shiftId } : r;
    },
  },
  create_shift: {
    description:
      "add a new shift for a Package. date YYYY-MM-DD, times HH:MM (24h, UK time). An end before the start is the next day.",
    input: z.object({
      packageId: z.string().min(1, "Choose a Package").max(64),
      date: day,
      start: hhmm("Enter a start time"),
      end: hhmm("Enter an end time"),
      carerId: id.optional(),
      jobRoleId: id.optional(),
    }),
    audit: "shift.create",
    target: "Shift",
    describe: async (i, { user }) => {
      const [p, c] = await Promise.all([
        prisma.package.findFirst({
          where: { id: i.packageId, agencyId: user.agencyId },
        }),
        i.carerId ? carerOf(user.agencyId, i.carerId) : null,
      ]);
      return p && (!i.carerId || c)
        ? `Create a shift at ${p.name} on ${i.date} ${i.start}–${i.end}${c ? ` for ${fullName(c)}` : ", left open"}`
        : null;
    },
    run: async (i, { user, via }) => {
      const startAt = londonTime(i.date, i.start);
      const endAt = londonTime(
        i.end <= i.start ? addDays(i.date, 1) : i.date,
        i.end,
      );
      if (!startAt || !endAt)
        return { ok: false, error: "Check the date and times" };
      if (
        i.jobRoleId &&
        !(await prisma.jobRole.findFirst({
          where: { id: i.jobRoleId, agencyId: user.agencyId },
        }))
      )
        return { ok: false, error: "Job role not found" };
      const r = await createShift(user.agencyId, {
        packageId: i.packageId,
        startAt,
        endAt,
        jobRoleId: i.jobRoleId ?? null,
        carerId: i.carerId ?? null,
        via,
      });
      return r.ok ? { ok: true, message: r.message, id: r.shiftId } : r;
    },
  },
  decide_request: {
    description: "approve or decline a carer's request.",
    input: z.object({ requestId: id, approve: z.boolean() }),
    audit: "request.decide",
    target: "ShiftRequest",
    describe: async (i, { user }) => {
      const r = await prisma.shiftRequest.findFirst({
        where: {
          id: i.requestId,
          agencyId: user.agencyId,
          status: "PENDING",
        },
        include: { carer: true },
      });
      return r
        ? `${i.approve ? "Approve" : "Decline"} ${fullName(r.carer)}'s ${r.kind.toLowerCase().replace("_", " ")} request`
        : null;
    },
    run: async (i, { user }) => {
      const r = await decideRequest(
        user.agencyId,
        i.requestId,
        i.approve,
        user.id,
      );
      return r.ok ? { ...r, id: i.requestId } : r;
    },
  },
  generate_rota: {
    description:
      "generate shifts from a rota (its id, or 'all') for this week (0) or next week (1).",
    input: z.object({
      rotaId: id,
      week: z.union([z.literal(0), z.literal(1)]),
    }),
    audit: "rota.generate",
    target: "Rota",
    describe: async (i, { user }) => {
      const label = i.week === 0 ? "this week" : "next week";
      if (i.rotaId === "all")
        return `Generate shifts from every rota for ${label}`;
      const r = await prisma.rota.findFirst({
        where: { id: i.rotaId, agencyId: user.agencyId },
        include: { package: true },
      });
      return r
        ? `Generate ${label}'s shifts from ${r.package.name}'s rota`
        : null;
    },
    run: async (i, { user }) => {
      const monday = addDays(londonMonday(), 7 * i.week);
      const rotas =
        i.rotaId === "all"
          ? await prisma.rota.findMany({
              where: { agencyId: user.agencyId, active: true },
            })
          : [{ id: i.rotaId as string }];
      const messages: string[] = [];
      for (const r of rotas) {
        const res = await generateFromRota(user.agencyId, r.id, monday);
        if (!res.ok) return res;
        messages.push(res.message);
      }
      return { ok: true, message: messages.join(". ") || "No rotas yet" };
    },
  },
};
