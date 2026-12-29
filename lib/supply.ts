// Supply (D39): asking agencies on the provider's Preferred Supply List to
// cover open shifts with agency workers.
//
// Each agency gets its own shift-request link (lib/links.ts): it sees only the
// time, area and role, and answers with a worker or a no. A coordinator then
// confirms one offer, after the agency has confirmed that worker's DBS and
// right to work (we can't check another agency's staff). The shift becomes
// SUPPLIED; the other requests are closed. After the visit the coordinator
// confirms the hours (the visit is then done, and can be invoiced) or records
// that nobody came.
import { recordAudit, type AuditActor } from "./audit";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { fmtRange } from "./format";
import { createLink, postcodeArea } from "./links";
import { absoluteUrl } from "./url";

export type SupplyStatus =
  | "SENT"
  | "OFFERED"
  | "DECLINED"
  | "BOOKED"
  | "DONE"
  | "NO_SHOW"
  | "CANCELLED";
export const LIVE: SupplyStatus[] = ["SENT", "OFFERED"];

export const SUPPLY_LABEL: Record<
  SupplyStatus,
  { label: string; tone: "info" | "ok" | "warn" | "bad" | "muted" }
> = {
  SENT: { label: "Asked", tone: "muted" },
  OFFERED: { label: "Offered a worker", tone: "info" },
  DECLINED: { label: "Can't cover", tone: "muted" },
  BOOKED: { label: "Booked", tone: "ok" },
  DONE: { label: "Hours confirmed", tone: "ok" },
  NO_SHOW: { label: "Didn't attend", tone: "bad" },
  CANCELLED: { label: "No longer needed", tone: "muted" },
};

type Result = { ok: true; message: string } | { ok: false; error: string };

/** Days a request link stays open: until the shift starts, and never more than three. */
export function linkDays(shiftStart: Date, now = new Date()): number {
  return Math.max(
    0.05,
    Math.min(3, (shiftStart.getTime() - now.getTime()) / 86_400_000),
  );
}

/** Asks each chosen agency to cover an open shift. Returns their links (emailed where we have an address). */
export async function sendRequests(
  agencyId: string,
  shiftId: string,
  supplyAgencyIds: string[],
  by: AuditActor,
) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: { package: true, jobRole: true, agency: true },
  });
  if (!shift || shift.status !== "OPEN")
    return { ok: false as const, error: "That shift isn't open." };
  if (shift.startAt <= new Date())
    return { ok: false as const, error: "That shift has already started." };
  const agencies = await prisma.supplyAgency.findMany({
    where: { id: { in: supplyAgencyIds }, agencyId, active: true },
    orderBy: { rank: "asc" },
  });
  if (!agencies.length)
    return { ok: false as const, error: "Choose at least one agency." };
  const asked = new Set(
    (
      await prisma.supplyRequest.findMany({
        where: { shiftId, status: { in: LIVE } },
        select: { supplyAgencyId: true },
      })
    ).map((r) => r.supplyAgencyId),
  );
  const sent: { agency: string; url: string; emailed: boolean }[] = [];
  const when = fmtRange(shift.startAt, shift.endAt);
  for (const a of agencies.filter((x) => !asked.has(x.id))) {
    const link = await createLink({
      agencyId,
      kind: "SHIFT_REQUEST",
      purpose: `Shift request to ${a.name}: ${when}`,
      createdById: by.id ?? "",
      shiftId,
      days: linkDays(shift.startAt),
    });
    await prisma.supplyRequest.create({
      data: {
        agencyId,
        shiftId,
        supplyAgencyId: a.id,
        linkId: link.id,
        sentById: by.id,
      },
    });
    const url = await absoluteUrl(`/l/${link.token}`);
    let emailed = false;
    if (a.email) {
      emailed = (
        await sendEmail({
          agencyId,
          to: a.email,
          subject: `${shift.agency.name}: can you cover a shift ${when}?`,
          text: `Hello${a.contactName ? ` ${a.contactName}` : ""},\n\n${shift.agency.name} needs ${shift.jobRole?.name ?? "a care worker"} for ${when} in ${postcodeArea(shift.package.postcode)}.\n\nCan you cover it? Answer here (no account needed):\n${url}\n\nThe link closes when the shift starts. Thank you.`,
        })
      ).delivered;
    }
    sent.push({ agency: a.name, url, emailed });
  }
  if (sent.length)
    await recordAudit(by, {
      action: "supply.request",
      summary: `Asked ${sent.map((s) => s.agency).join(", ")} to cover ${when} at ${shift.package.name}`,
      targetType: "Shift",
      targetId: shiftId,
    });
  return {
    ok: true as const,
    sent,
    alreadyAsked: agencies.filter((x) => asked.has(x.id)).map((x) => x.name),
  };
}

/** An agency answered its link. Called from the public link page. */
export async function recordAnswer(
  linkId: string,
  answer: { cover: boolean; worker?: string; contact?: string },
) {
  const req = await prisma.supplyRequest.findUnique({
    where: { linkId },
    include: { supplyAgency: true, shift: { include: { package: true } } },
  });
  if (!req || !LIVE.includes(req.status as SupplyStatus)) return;
  await prisma.supplyRequest.update({
    where: { id: req.id },
    data: answer.cover
      ? {
          status: "OFFERED",
          workerName: answer.worker?.slice(0, 80) ?? null,
          workerContact: answer.contact?.slice(0, 120) ?? null,
          respondedAt: new Date(),
        }
      : { status: "DECLINED", respondedAt: new Date() },
  });
  if (answer.cover) {
    const office = await prisma.user.findMany({
      where: {
        agencyId: req.agencyId,
        role: { in: ["ADMIN", "COORDINATOR"] },
        deactivatedAt: null,
      },
      select: { email: true },
    });
    const label = `${fmtRange(req.shift.startAt, req.shift.endAt)} at ${req.shift.package.name}`;
    const link = await absoluteUrl("/supply/manage");
    for (const u of office) {
      await sendEmail({
        agencyId: req.agencyId,
        to: u.email,
        subject: `${req.supplyAgency.name} can cover ${label}`,
        text: `${req.supplyAgency.name} offered ${answer.worker} for ${label}.\n\nConfirm it in Flowstate: ${link}`,
      }).catch(() => undefined);
    }
  }
}

/** Confirms an agency's offer: the shift is covered by their worker, and the other requests close. */
export async function bookOffer(
  agencyId: string,
  requestId: string,
  checksConfirmed: boolean,
  by: AuditActor,
): Promise<Result> {
  if (!checksConfirmed)
    return {
      ok: false,
      error:
        "Confirm the agency has checked this worker's DBS and right to work.",
    };
  const req = await prisma.supplyRequest.findFirst({
    where: { id: requestId, agencyId },
    include: {
      supplyAgency: true,
      shift: { include: { package: true, agency: true } },
    },
  });
  if (!req || req.status !== "OFFERED")
    return { ok: false, error: "That offer isn't open any more." };
  if (req.shift.status !== "OPEN")
    return { ok: false, error: "That shift is already covered." };
  if (req.shift.startAt <= new Date())
    return { ok: false, error: "That shift has already started." };
  // Claim the shift: only one confirmation can win.
  const claimed = await prisma.shift.updateMany({
    where: { id: req.shiftId, status: "OPEN", carerId: null },
    data: { status: "SUPPLIED" },
  });
  if (!claimed.count)
    return { ok: false, error: "That shift is already covered." };
  await prisma.supplyRequest.update({
    where: { id: req.id },
    data: { status: "BOOKED", checksConfirmed: true, bookedAt: new Date() },
  });
  const label = `${fmtRange(req.shift.startAt, req.shift.endAt)} at ${req.shift.package.name}`;
  await closeOthers(
    req.shiftId,
    req.id,
    `${req.shift.agency.name}: the shift ${label} has been covered. Thank you, no need to answer.`,
  );
  await recordAudit(by, {
    action: "supply.book",
    summary: `Booked ${req.workerName ?? "a worker"} from ${req.supplyAgency.name} for ${label}`,
    targetType: "Shift",
    targetId: req.shiftId,
  });
  return {
    ok: true,
    message: `${req.workerName ?? "Their worker"} from ${req.supplyAgency.name} is booked.`,
  };
}

/** Closes a shift's other live requests and their links, telling those agencies. */
async function closeOthers(
  shiftId: string,
  keepId: string | null,
  note: string,
): Promise<number> {
  const others = await prisma.supplyRequest.findMany({
    where: {
      shiftId,
      status: { in: LIVE },
      ...(keepId ? { id: { not: keepId } } : {}),
    },
    include: { supplyAgency: true },
  });
  if (!others.length) return 0;
  await prisma.supplyRequest.updateMany({
    where: { id: { in: others.map((o) => o.id) } },
    data: { status: "CANCELLED" },
  });
  await prisma.link.updateMany({
    where: {
      id: { in: others.map((o) => o.linkId).filter((x): x is string => !!x) },
    },
    data: { revokedAt: new Date() },
  });
  for (const o of others)
    if (o.supplyAgency.email)
      await sendEmail({
        agencyId: others[0]!.agencyId,
        to: o.supplyAgency.email,
        subject: note.split(". ")[0]!,
        text: note,
      }).catch(() => undefined);
  return others.length;
}

/** After the visit: the hours the agency worker did. The visit is then done, and can be invoiced. */
export async function confirmHours(
  agencyId: string,
  requestId: string,
  minutes: number,
  by: AuditActor,
): Promise<Result> {
  const req = await prisma.supplyRequest.findFirst({
    where: { id: requestId, agencyId },
    include: { supplyAgency: true, shift: { include: { package: true } } },
  });
  if (!req || req.status !== "BOOKED")
    return { ok: false, error: "That booking isn't waiting for hours." };
  if (req.shift.endAt > new Date())
    return { ok: false, error: "Confirm the hours after the shift has ended." };
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60)
    return { ok: false, error: "Hours must be between 0 and 24." };
  await prisma.$transaction([
    prisma.supplyRequest.update({
      where: { id: req.id },
      data: { status: "DONE", minutesWorked: minutes },
    }),
    prisma.shift.update({
      where: { id: req.shiftId },
      data: { status: "COMPLETED" },
    }),
  ]);
  await recordAudit(by, {
    action: "supply.hours",
    summary: `Confirmed ${(minutes / 60).toFixed(2)}h by ${req.workerName ?? "the agency worker"} (${req.supplyAgency.name}) at ${req.shift.package.name}`,
    targetType: "Shift",
    targetId: req.shiftId,
  });
  return { ok: true, message: "Hours confirmed." };
}

/** Nobody came: the shift goes back to open (and shows as uncovered). */
export async function recordNoShow(
  agencyId: string,
  requestId: string,
  by: AuditActor,
): Promise<Result> {
  const req = await prisma.supplyRequest.findFirst({
    where: { id: requestId, agencyId },
    include: { supplyAgency: true, shift: { include: { package: true } } },
  });
  if (!req || req.status !== "BOOKED")
    return { ok: false, error: "That booking isn't open." };
  if (req.shift.startAt > new Date())
    return {
      ok: false,
      error: "The shift hasn't started yet. Cancel the booking instead.",
    };
  await prisma.$transaction([
    prisma.supplyRequest.update({
      where: { id: req.id },
      data: { status: "NO_SHOW" },
    }),
    prisma.shift.update({
      where: { id: req.shiftId },
      data: { status: "OPEN" },
    }),
  ]);
  await recordAudit(by, {
    action: "supply.no_show",
    summary: `${req.supplyAgency.name}'s worker didn't attend ${fmtRange(req.shift.startAt, req.shift.endAt)} at ${req.shift.package.name}`,
    targetType: "Shift",
    targetId: req.shiftId,
  });
  return { ok: true, message: "Recorded. The shift is open again." };
}

/** Before the shift: the agency worker is no longer needed. */
export async function cancelBooking(
  agencyId: string,
  requestId: string,
  by: AuditActor,
): Promise<Result> {
  const req = await prisma.supplyRequest.findFirst({
    where: { id: requestId, agencyId },
    include: {
      supplyAgency: true,
      shift: { include: { package: true, agency: true } },
    },
  });
  if (!req || req.status !== "BOOKED")
    return { ok: false, error: "That booking isn't open." };
  if (req.shift.startAt <= new Date())
    return {
      ok: false,
      error:
        "The shift has started. Confirm the hours or record that nobody came.",
    };
  const label = `${fmtRange(req.shift.startAt, req.shift.endAt)} at ${req.shift.package.name}`;
  await prisma.$transaction([
    prisma.supplyRequest.update({
      where: { id: req.id },
      data: { status: "CANCELLED" },
    }),
    prisma.shift.update({
      where: { id: req.shiftId },
      data: { status: "OPEN" },
    }),
  ]);
  if (req.supplyAgency.email)
    await sendEmail({
      agencyId,
      to: req.supplyAgency.email,
      subject: `${req.shift.agency.name}: booking cancelled`,
      text: `${req.shift.agency.name} no longer needs ${req.workerName ?? "your worker"} for ${label}. Sorry for the change.`,
    }).catch(() => undefined);
  await recordAudit(by, {
    action: "supply.cancel",
    summary: `Cancelled ${req.supplyAgency.name}'s worker for ${label}`,
    targetType: "Shift",
    targetId: req.shiftId,
  });
  return { ok: true, message: "Cancelled. The shift is open again." };
}

/** A shift was cancelled or covered another way: close its live requests and any booking. */
export async function releaseShift(
  shiftId: string,
  note: string,
): Promise<number> {
  const told = await closeOthers(shiftId, null, note);
  await prisma.supplyRequest.updateMany({
    where: { shiftId, status: "BOOKED" },
    data: { status: "CANCELLED" },
  });
  return told;
}
