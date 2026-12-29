// Shift rules shared by the office screens, Assist and the Carer API, so a
// booking follows the same rules however it's made.
import type { SignalKind } from "@prisma/client";

import { bestCheck, expiryState } from "./checks";
import { prisma } from "./db";
import { endDecision, LATE_AFTER_MINS, recordDecision, type Ended } from "./decisions";
import { closeInbox } from "./inbox";
import { fmtRange, fullName } from "./format";
import { genderFit, preferenceWords } from "./gender";
import { milesBetween } from "./geo";
import { speaks, wanted } from "./language";
import {
  complianceGate,
  RAPPORT_LOW,
  pairLevel,
  rapportPairs,
  readinessIssues,
  type RapportLevel,
} from "./qualifiers";
import {
  reportCheckIn,
  reportShiftCompleted,
  reportShiftPickedUp,
} from "./elements-sync";
import { releaseShift } from "./supply";
import { addDays, londonTime } from "./time";
import { readTuning, weights } from "./tuning";

export type Result =
  | { ok: true; message: string }
  | { ok: false; error: string };

async function signal(
  agencyId: string,
  kind: SignalKind,
  carerId: string,
  packageId: string,
  value?: number,
) {
  await prisma.signal.create({
    data: { agencyId, kind, carerId, packageId, value },
  });
}

/** Overlapping booked shifts for a carer. */
async function clashes(
  carerId: string,
  startAt: Date,
  endAt: Date,
  exceptShiftId?: string,
) {
  return prisma.shift.findFirst({
    where: {
      carerId,
      status: { in: ["BOOKED", "COMPLETED"] },
      id: exceptShiftId ? { not: exceptShiftId } : undefined,
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    include: { package: true },
  });
}

/** Book a carer onto a shift. The Compliance gate and clashes block it. */
/** A carer turned down an offered shift: one of Rapport's signals (D17). */
export async function offerDeclined(
  agencyId: string,
  carerId: string,
  packageId: string,
): Promise<void> {
  await signal(agencyId, "OFFER_DECLINED", carerId, packageId);
}

export async function bookShift(
  agencyId: string,
  shiftId: string,
  carerId: string,
  opts: {
    viaOffer?: boolean;
    /** How it was booked, for the decision log (D91). "rota" isn't logged: nobody is choosing. */
    via?: string;
  } = {},
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "Shift not found" };
  if (shift.status === "CANCELLED" || shift.status === "COMPLETED")
    return { ok: false, error: "That shift is closed" };
  if (shift.status === "SUPPLIED")
    return {
      ok: false,
      error:
        "An agency worker covers that shift. Cancel their booking in Supply first.",
    };
  if (shift.endAt < new Date())
    return { ok: false, error: "That shift has already ended" };
  const gate = await complianceGate(agencyId, carerId);
  if (gate) return { ok: false, error: `Can't book: ${gate}` };
  const clash = await clashes(carerId, shift.startAt, shift.endAt, shift.id);
  if (clash)
    return {
      ok: false,
      error: `Clashes with ${fmtRange(clash.startAt, clash.endAt)} at ${clash.package.name}`,
    };
  const carer = await prisma.carer.findUniqueOrThrow({
    where: { id: carerId },
  });
  await prisma.shift.update({
    where: { id: shift.id },
    data: { carerId, status: "BOOKED" },
  });
  if (shift.carerId !== carerId) {
    if (shift.carerId) await endDecision(shift.id, "HANDED_OVER");
    if (opts.via !== "rota")
      await recordDecision(shift.id, opts.via ?? "form", () => suggestCarers(agencyId, shift.id));
  }
  if (opts.viaOffer) {
    await signal(agencyId, "OFFER_ACCEPTED", carerId, shift.packageId);
    // Picked up an open shift: counts towards Peak's Passionboard goals (D47).
    reportShiftPickedUp(agencyId, carer, shift.id);
  }
  // Covered by our own carer: any agencies still asked are told it's no longer needed.
  await releaseShift(
    shift.id,
    `The shift ${fmtRange(shift.startAt, shift.endAt)} has been covered. Thank you, no need to answer.`,
  );
  await closeInbox(agencyId, `fill:${shift.id}`);
  return {
    ok: true,
    message: `${fullName(carer)} booked ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name}`,
  };
}

/** Take the carer off a shift; it goes back to open. */
export async function unassignShift(
  agencyId: string,
  shiftId: string,
  how: Ended = "TAKEN_OFF",
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId, status: "BOOKED" },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "No booked shift found" };
  await prisma.shift.update({
    where: { id: shift.id },
    data: { carerId: null, status: "OPEN" },
  });
  await endDecision(shift.id, how);
  return {
    ok: true,
    message: `${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name} is open again`,
  };
}

/**
 * Move a shift: another time, another carer, or both. Leave carerId out to keep
 * whoever is on it; null leaves it open. Nothing changes unless all of it can.
 */
export async function moveShift(
  agencyId: string,
  shiftId: string,
  to: { startAt: Date; endAt: Date; carerId?: string | null },
  now = new Date(),
  via = "form",
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: { package: true, carer: true },
  });
  if (!shift) return { ok: false, error: "Shift not found" };
  const carerId = to.carerId === undefined ? shift.carerId : to.carerId;
  const { startAt, endAt } = to;
  if (
    startAt.getTime() === shift.startAt.getTime() &&
    endAt.getTime() === shift.endAt.getTime()
  ) {
    if (carerId === shift.carerId)
      return { ok: false, error: "It's already there" };
    if (shift.checkInAt)
      return { ok: false, error: "The carer has already checked in" };
    return carerId
      ? bookShift(agencyId, shiftId, carerId, { via })
      : unassignShift(agencyId, shiftId);
  }

  if (shift.status === "SUPPLIED")
    return {
      ok: false,
      error:
        "An agency worker is booked for that time. Cancel their booking in Supply first.",
    };
  if (shift.status !== "OPEN" && shift.status !== "BOOKED")
    return { ok: false, error: "That shift is closed" };
  if (shift.checkInAt)
    return { ok: false, error: "The carer has already checked in" };
  if (shift.endAt < now)
    return { ok: false, error: "That shift has already ended" };
  if (!(endAt > startAt))
    return { ok: false, error: "The end must be after the start" };
  if (endAt.getTime() - startAt.getTime() > 24 * 3_600_000)
    return { ok: false, error: "A shift can't be longer than 24 hours" };
  if (endAt < now) return { ok: false, error: "That time has already passed" };
  // Carers have been texted the old time, and their YES would book the new one.
  if (
    await prisma.pushbotCampaign.findFirst({
      where: { shiftId, status: "RUNNING" },
    })
  )
    return {
      ok: false,
      error:
        "Carers are being texted the old time. Stop filling it on the Pushbots page first.",
    };
  const carer = carerId
    ? await prisma.carer.findFirst({ where: { id: carerId, agencyId } })
    : null;
  if (carerId) {
    if (!carer) return { ok: false, error: "Carer not found" };
    const gate = await complianceGate(agencyId, carerId);
    if (gate) return { ok: false, error: `Can't book: ${gate}` };
    const clash = await clashes(carerId, startAt, endAt, shift.id);
    if (clash)
      return {
        ok: false,
        error: `Clashes with ${fmtRange(clash.startAt, clash.endAt)} at ${clash.package.name}`,
      };
  }

  // Only if it's still as we read it: someone may have booked or checked in meanwhile.
  const { count } = await prisma.shift.updateMany({
    where: {
      id: shift.id,
      status: shift.status,
      carerId: shift.carerId,
      checkInAt: null,
      startAt: shift.startAt,
      endAt: shift.endAt,
    },
    data: {
      startAt,
      endAt,
      carerId,
      status: carerId ? "BOOKED" : "OPEN",
      ...(shift.rotaId && !shift.rotaStartAt
        ? { rotaStartAt: shift.startAt, rotaEndAt: shift.endAt }
        : {}),
    },
  });
  if (!count)
    return {
      ok: false,
      error: "Someone changed that shift just now. Look again.",
    };

  if (carerId !== shift.carerId) {
    if (shift.carerId) await endDecision(shift.id, carerId ? "HANDED_OVER" : "TAKEN_OFF");
    if (carerId) await recordDecision(shift.id, via, () => suggestCarers(agencyId, shift.id, now));
  }

  // A carer who said no to the old time can be offered the new one.
  // (The texts themselves stay in the log.)
  await prisma.shiftOffer.deleteMany({ where: { shiftId } });
  const was = fmtRange(shift.startAt, shift.endAt);
  const asked = await releaseShift(
    shift.id,
    `The shift ${was} is no longer needed at that time. Thank you, no need to answer.`,
  );
  if (carerId) await closeInbox(agencyId, `fill:${shift.id}`);

  const off = carerId
    ? await prisma.shiftRequest.findFirst({
        where: {
          carerId,
          kind: "TIME_OFF",
          status: "APPROVED",
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      })
    : null;
  const tell = [shift.carer, carer].filter(
    (c, i, all) => c && all.findIndex((x) => x?.id === c.id) === i,
  );
  return {
    ok: true,
    message: [
      `${shift.package.name}: ${was} is now ${fmtRange(startAt, endAt)}${carerId === shift.carerId ? "" : carer ? `, with ${fullName(carer)}` : ", left open"}.`,
      off ? `${carer!.firstName} has approved time off then.` : "",
      tell.length
        ? `Let ${tell.map((c) => c!.firstName).join(" and ")} know: we haven't told them.`
        : "",
      asked
        ? `The ${asked === 1 ? "agency" : "agencies"} you asked about the old time can no longer answer. Ask again if you still need cover.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export async function cancelShift(
  agencyId: string,
  shiftId: string,
  by: "AGENCY" | "CLIENT" | "CARER",
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: {
      id: shiftId,
      agencyId,
      status: { in: ["OPEN", "BOOKED", "SUPPLIED"] },
    },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "No open or booked shift found" };
  await prisma.shift.update({
    where: { id: shift.id },
    data: { status: "CANCELLED", cancelledBy: by },
  });
  await endDecision(shift.id, by === "CARER" ? "CARER_CANCELLED" : "CANCELLED");
  await releaseShift(
    shift.id,
    `The shift ${fmtRange(shift.startAt, shift.endAt)} has been cancelled. Thank you, no need to answer.`,
  );
  // Only a carer's own cancellation counts against them (Peak fairness rules).
  if (by === "CARER" && shift.carerId)
    await signal(agencyId, "NO_SHOW", shift.carerId, shift.packageId);
  return {
    ok: true,
    message: `Cancelled ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name}`,
  };
}

export async function createShift(
  agencyId: string,
  input: {
    packageId: string;
    startAt: Date;
    endAt: Date;
    jobRoleId?: string | null;
    carerId?: string | null;
    via?: string;
  },
): Promise<Result & { shiftId?: string }> {
  if (!(input.endAt > input.startAt))
    return { ok: false, error: "The end must be after the start" };
  if (input.endAt.getTime() - input.startAt.getTime() > 24 * 3_600_000)
    return { ok: false, error: "A shift can't be longer than 24 hours" };
  const pkg = await prisma.package.findFirst({
    where: { id: input.packageId, agencyId },
  });
  if (!pkg) return { ok: false, error: "Package not found" };
  const shift = await prisma.shift.create({
    data: {
      agencyId,
      packageId: pkg.id,
      startAt: input.startAt,
      endAt: input.endAt,
      jobRoleId: input.jobRoleId ?? null,
      status: "OPEN",
    },
  });
  if (input.carerId) {
    const booked = await bookShift(agencyId, shift.id, input.carerId, { via: input.via });
    if (!booked.ok)
      return {
        ok: true,
        shiftId: shift.id,
        message: `Shift created but left open — ${booked.error}`,
      };
  }
  return {
    ok: true,
    shiftId: shift.id,
    message: `Shift created for ${fmtRange(input.startAt, input.endAt)} at ${pkg.name}`,
  };
}

/** Create a week of shifts from a rota, skipping any already there. The week starts on a Monday, "2027-07-05"; its times are UK time. */
export async function generateFromRota(
  agencyId: string,
  rotaId: string,
  monday: string,
): Promise<Result> {
  const rota = await prisma.rota.findFirst({
    where: { id: rotaId, agencyId, active: true },
    include: { lines: true, package: true },
  });
  if (!rota) return { ok: false, error: "Rota not found" };
  let created = 0;
  let left = 0;
  for (const line of rota.lines) {
    const day = addDays(monday, line.weekday);
    const startAt = londonTime(day, line.startTime);
    const endAt = londonTime(
      line.endTime <= line.startTime ? addDays(day, 1) : day,
      line.endTime,
    );
    if (!startAt || !endAt) continue;
    if (endAt < new Date()) continue;
    const exists = await prisma.shift.findFirst({
      where: {
        packageId: rota.packageId,
        status: { not: "CANCELLED" },
        // There already, or moved from there by hand.
        OR: [
          { startAt, endAt },
          { rotaId: rota.id, rotaStartAt: startAt, rotaEndAt: endAt },
        ],
      },
    });
    if (exists) continue;
    const shift = await prisma.shift.create({
      data: {
        agencyId,
        packageId: rota.packageId,
        rotaId: rota.id,
        jobRoleId: line.jobRoleId,
        startAt,
        endAt,
        status: "OPEN",
      },
    });
    created++;
    if (line.carerId) {
      const booked = await bookShift(agencyId, shift.id, line.carerId, { via: "rota" });
      if (!booked.ok) left++;
    } else left++;
  }
  return {
    ok: true,
    message: `${created} shift${created === 1 ? "" : "s"} created for ${rota.package.name}${left ? `, ${left} left open` : ""}`,
  };
}

/** Approve or decline a carer's request. */
export async function decideRequest(
  agencyId: string,
  requestId: string,
  approve: boolean,
  userId: string,
): Promise<Result> {
  const req = await prisma.shiftRequest.findFirst({
    where: { id: requestId, agencyId, status: "PENDING" },
    include: { carer: true, shift: { include: { package: true } } },
  });
  if (!req) return { ok: false, error: "No pending request found" };
  const who = fullName(req.carer);
  if (approve) {
    if (req.kind === "SHIFT" && req.shift) {
      const booked = await bookShift(agencyId, req.shift.id, req.carerId, {
        viaOffer: true,
        via: "request",
      });
      if (!booked.ok) return booked;
    }
    if (req.kind === "SWAP" && req.shift) {
      await unassignShift(agencyId, req.shift.id, "SWAPPED");
      await signal(agencyId, "SWAP_OFF", req.carerId, req.shift.packageId);
    }
  }
  await prisma.shiftRequest.update({
    where: { id: req.id },
    data: {
      status: approve ? "APPROVED" : "DECLINED",
      decidedById: userId,
      decidedAt: new Date(),
    },
  });
  if (
    req.kind === "SWAP" &&
    !(await prisma.shiftRequest.findFirst({
      where: { carerId: req.carerId, kind: "SWAP", status: "PENDING" },
      select: { id: true },
    }))
  )
    await closeInbox(agencyId, `cover:${req.carerId}`);
  const what =
    req.kind === "TIME_OFF"
      ? "time off"
      : req.kind === "SWAP"
        ? "swap"
        : "shift request";
  return {
    ok: true,
    message: `${approve ? "Approved" : "Declined"} ${who}'s ${what}${approve && req.kind === "SWAP" ? " — the shift is open again" : ""}`,
  };
}

/** A carer asks for an open shift (from the carer app's pool). */
export async function requestOpenShift(
  agencyId: string,
  carerId: string,
  shiftId: string,
  note?: string | null,
): Promise<"requested" | "gone" | "overlap"> {
  const shift = await prisma.shift.findFirst({
    where: {
      id: shiftId,
      agencyId,
      status: "OPEN",
      startAt: { gt: new Date() },
    },
  });
  if (!shift) return "gone";
  if (await clashes(carerId, shift.startAt, shift.endAt)) return "overlap";
  const existing = await prisma.shiftRequest.findFirst({
    where: { carerId, shiftId, status: "PENDING" },
  });
  if (!existing)
    await prisma.shiftRequest.create({
      data: {
        agencyId,
        carerId,
        kind: "SHIFT",
        shiftId,
        note: note?.slice(0, 200) || null,
      },
    });
  return "requested";
}

/** Visit check-in from the carer app: records punctuality. */
export async function checkIn(
  agencyId: string,
  carerId: string,
  shiftId: string,
  now = new Date(),
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId, carerId, status: "BOOKED" },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "That shift isn't yours" };
  if (shift.checkInAt) return { ok: false, error: "You've already checked in" };
  if (now.getTime() < shift.startAt.getTime() - 60 * 60_000)
    return { ok: false, error: "It's too early to check in" };
  await prisma.shift.update({
    where: { id: shift.id },
    data: { checkInAt: now },
  });
  const lateMins = Math.round(
    (now.getTime() - shift.startAt.getTime()) / 60_000,
  );
  await signal(
    agencyId,
    lateMins > LATE_AFTER_MINS ? "LATE" : "ON_TIME",
    carerId,
    shift.packageId,
    Math.max(0, lateMins),
  );
  const carer = await prisma.carer.findUnique({ where: { id: carerId } });
  if (carer) reportCheckIn(agencyId, carer, shift.id, lateMins);
  return { ok: true, message: `Checked in at ${shift.package.name}` };
}

export async function checkOut(
  agencyId: string,
  carerId: string,
  shiftId: string,
  now = new Date(),
): Promise<Result> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId, carerId, status: "BOOKED" },
    include: { package: true },
  });
  if (!shift?.checkInAt) return { ok: false, error: "Check in first" };
  const breakMins = shift.breakStartedAt
    ? shift.breakMins +
      Math.round((now.getTime() - shift.breakStartedAt.getTime()) / 60_000)
    : shift.breakMins;
  await prisma.shift.update({
    where: { id: shift.id },
    data: {
      checkOutAt: now,
      status: "COMPLETED",
      breakStartedAt: null,
      breakMins,
    },
  });
  await signal(agencyId, "SHIFT_COMPLETED", carerId, shift.packageId);
  const carer = await prisma.carer.findUnique({ where: { id: carerId } });
  if (carer) reportShiftCompleted(agencyId, carer, shift.id);
  return { ok: true, message: "Checked out. Thank you." };
}

// ── Suggestions: who to book, with reasons ────────────────────────────────

export interface Suggestion {
  carerId: string;
  name: string;
  score: number;
  reasons: string[];
  blockers: string[];
  /** Rapport with this Package, as a level (D66). */
  rapport: RapportLevel;
}

/** A booking a plan makes before anything is saved. */
export interface PlannedShift {
  id: string;
  carerId: string;
  packageId: string;
  startAt: Date;
  endAt: Date;
  package: { name: string; lat: number | null; lng: number | null };
}

/** Rank carers for an open shift: team and Rapport first, then distance; blockers shown, never hidden. */
export async function suggestCarers(
  agencyId: string,
  shiftId: string,
  now = new Date(),
  /** While planning several shifts (D94): bookings the plan already makes, and who to leave out. */
  plan: { taken?: PlannedShift[]; without?: string[] } = {},
): Promise<Suggestion[]> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: {
      package: {
        include: {
          team: true,
          members: { where: { endedOn: null }, select: { language: true } },
        },
      },
      jobRole: true,
      agency: { select: { suggestTuning: true } },
    },
  });
  if (!shift) return [];
  const weigh = weights(readTuning(shift.agency.suggestTuning));
  const weekAgo = new Date(shift.startAt.getTime() - 7 * 86_400_000);
  const weekOn = new Date(shift.startAt.getTime() + 7 * 86_400_000);
  const [carers, pairs, booked, timeOff] = await Promise.all([
    prisma.carer.findMany({
      where: { agencyId, status: "ACTIVE" },
      include: { checks: true },
    }),
    rapportPairs(agencyId, now, { packageId: shift.packageId }),
    prisma.shift.findMany({
      where: {
        agencyId,
        status: { in: ["BOOKED"] },
        carerId: { not: null },
        startAt: { gte: weekAgo, lte: weekOn },
      },
      include: { package: true },
    }),
    prisma.shiftRequest.findMany({
      where: {
        agencyId,
        kind: "TIME_OFF",
        status: "APPROVED",
        startAt: { lte: shift.endAt },
        endAt: { gte: shift.startAt },
      },
    }),
  ]);
  const planned = new Set(plan.taken?.map((t) => t.id));
  const nearby = [
    ...booked.filter((b) => !planned.has(b.id)),
    ...(plan.taken ?? []),
  ];
  const team = new Set(shift.package.team.map((t) => t.carerId));
  const rapport = new Map(pairs.map((p) => [p.carerId, p.rapport]));
  const off = new Set(timeOff.map((t) => t.carerId));

  // The Efficiency library, where it can be worked out (D98).
  const language = wanted(shift.package.language);
  const alsoSpoken = [
    ...new Set(shift.package.members.flatMap((m) => wanted(m.language) ?? [])),
  ];
  const visited = new Set(
    pairs.filter((p) => p.stats.visits > 0).map((p) => p.carerId),
  );
  // Others on the same visit, for the mix of skills between them.
  const beside = nearby.filter(
    (n) =>
      n.packageId === shift.packageId &&
      n.id !== shift.id &&
      n.startAt < shift.endAt &&
      n.endAt > shift.startAt,
  );
  const lacks = (id: string | null) => {
    const checks = carers.find((c) => c.id === id)?.checks ?? [];
    return (shift.jobRole?.requiredTraining ?? []).filter((t) =>
      ["MISSING", "EXPIRED"].includes(
        expiryState(bestCheck(checks, "TRAINING", t), now),
      ),
    );
  };

  const out: Suggestion[] = [];
  for (const c of carers) {
    if (plan.without?.includes(c.id)) continue;
    const reasons: string[] = [];
    const blockers: string[] = [];
    let score = 0;
    const r = rapport.get(c.id);
    if (team.has(c.id)) {
      // Being on the team doesn't make up for a pairing that isn't working.
      if (!r || r.score >= RAPPORT_LOW) score += 30;
      reasons.push("on this Package's team");
    }
    const pair = pairs.find((p) => p.carerId === c.id);
    // Knowing each other helps; a pairing that hasn't been working counts against (D97).
    if (r && pair && (pair.stats.visits > 0 || r.score < RAPPORT_LOW)) {
      score += (r.score - RAPPORT_LOW) * weigh.rapport;
      if (r.score < RAPPORT_LOW)
        reasons.push("low Rapport with this person");
      else
        reasons.push(
          `${pair.stats.visits} visit${pair.stats.visits === 1 ? "" : "s"} together`,
        );
    }
    const miles = milesBetween(c, shift.package);
    if (miles !== null) {
      score -= miles * weigh.mile;
      reasons.push(`${miles.toFixed(1)} miles away`);
    }
    for (const s of [
      { kind: "DBS", label: "DBS" },
      { kind: "RIGHT_TO_WORK", label: "Right to work" },
    ] as const) {
      const state = expiryState(bestCheck(c.checks, s.kind), now);
      if (state === "EXPIRED" || state === "MISSING")
        blockers.push(`${s.label} ${state.toLowerCase()}`);
    }
    const gaps = (shift.jobRole?.requiredTraining ?? []).filter((t) =>
      ["MISSING", "EXPIRED"].includes(
        expiryState(bestCheck(c.checks, "TRAINING", t), now),
      ),
    );
    if (gaps.length) {
      score -= 20;
      reasons.push(`no ${gaps.join(", ")}`);
    }
    if (language) {
      if (speaks(c.languages, language)) {
        score += 15;
        reasons.push(`speaks ${language}, which they asked for`);
      } else reasons.push(`no ${language} recorded`);
    } else {
      const shared = alsoSpoken.find((l) => speaks(c.languages, l));
      if (shared) {
        score += 5;
        reasons.push(`speaks ${shared}, as someone there does`);
      }
    }
    const others = beside.filter((n) => n.carerId !== c.id);
    if (others.length) {
      if (others.every((n) => !visited.has(n.carerId!))) {
        if (visited.has(c.id)) {
          score += 10;
          reasons.push("knows them, and nobody else on this visit does");
        } else reasons.push("nobody on this visit would know them");
      }
      const adds = (shift.jobRole?.requiredTraining ?? []).filter(
        (t) =>
          !lacks(c.id).includes(t) &&
          others.every((n) => lacks(n.carerId).includes(t)),
      );
      if (adds.length) {
        score += 8;
        reasons.push(`has ${adds.join(", ")}, which nobody else there has`);
      }
    }
    const fit = genderFit(shift.package.preferredCarerGender, c.gender);
    // A stated preference is respected by suggestions and Pushbots; a coordinator can still book by hand (D64).
    if (fit === "mismatch")
      blockers.push(
        `this person ${preferenceWords(shift.package.preferredCarerGender!)}`,
      );
    else if (fit === "unknown") {
      score -= 10;
      reasons.push("gender not recorded");
    } else if (fit === "match")
      reasons.push("matches the preferred carer gender");
    if (off.has(c.id)) blockers.push("on approved time off");
    const mine = nearby.filter((n) => n.carerId === c.id && n.id !== shift.id);
    // Fewer different faces in a week (NICE asks for a small, familiar team).
    // Kept small, so it never outweighs rest or weekly hours.
    if (
      (!r || r.score >= RAPPORT_LOW) &&
      mine.some((n) => n.packageId === shift.packageId)
    ) {
      score += 6;
      reasons.push("already going there around then");
    }
    if (weigh.hour) {
      // Hours in the week around it: 3½ days either side.
      const half = 3.5 * 86_400_000;
      const hours = mine
        .filter((n) => Math.abs(+n.startAt - +shift.startAt) < half)
        .reduce((h, n) => h + (+n.endAt - +n.startAt) / 3_600_000, 0);
      score -= hours * weigh.hour;
      reasons.push(`${Math.round(hours)} hours booked that week`);
    }
    if (mine.some((n) => n.startAt < shift.endAt && n.endAt > shift.startAt))
      blockers.push("already booked then");
    else {
      const day = (list: typeof mine) =>
        readinessIssues(
          list.map((s) => ({
            id: s.id,
            startAt: s.startAt,
            endAt: s.endAt,
            lat: s.package.lat,
            lng: s.package.lng,
            label: s.package.name,
          })),
          c.maxWeeklyHours,
        );
      // What booking this would cause, including for the visits around it.
      const already = new Set(day(mine).map((i) => i.shiftId + i.reason));
      for (const i of day([...mine, shift])) {
        if (already.has(i.shiftId + i.reason)) continue;
        score -= 15;
        reasons.push(
          i.shiftId === shift.id || i.reason.includes("this week")
            ? i.reason
            : `their next visit: ${i.reason}`,
        );
      }
    }
    out.push({
      carerId: c.id,
      name: fullName(c),
      score: Math.round(score),
      reasons,
      blockers,
      rapport: pairLevel(pair),
    });
  }
  return out.sort(
    (a, b) =>
      (a.blockers.length ? 1 : 0) - (b.blockers.length ? 1 : 0) ||
      b.score - a.score,
  );
}

/**
 * A carer asks to come off booked visits, by text or through Gateway. They
 * stay booked until the office approves it in Requests. Only visits still
 * theirs and still to come, and once each. Returns how many were asked about.
 */
export async function askToComeOff(
  agencyId: string,
  carerId: string,
  shiftIds: string[],
  note: string,
): Promise<number> {
  const shifts = await prisma.shift.findMany({
    where: {
      id: { in: shiftIds },
      agencyId,
      carerId,
      status: "BOOKED",
      startAt: { gt: new Date() },
      requests: { none: { carerId, kind: "SWAP", status: "PENDING" } },
    },
    select: { id: true },
  });
  const { count } = await prisma.shiftRequest.createMany({
    data: shifts.map((s) => ({
      agencyId,
      carerId,
      kind: "SWAP" as const,
      shiftId: s.id,
      note,
    })),
  });
  return count;
}
