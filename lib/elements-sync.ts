// What Flowstate tells the Elements (D37). Gateway gets the people it should
// recognise when they call or text (carers, and Packages' key persons); Peak
// gets the work it scores (check-ins, completed visits, praise). Nothing about
// the person receiving care is sent: praise goes without its message.
import { prisma } from "./db";
import { fullName } from "./format";
import { inBackground, sendElementEvent } from "./elements";

export const carerPerson = (c: {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
}) => ({ personId: c.id, name: fullName(c), phone: c.phone, kind: "carer" });
export const keyPerson = (
  k: { id: string; name: string; phone: string | null },
  packageName: string,
) => ({
  personId: `key:${k.id}`,
  name: k.name,
  phone: k.phone,
  kind: "client",
  organisation: packageName,
});

/** Sends everyone with a phone number to Gateway, e.g. when it's switched on. Returns how many. */
export async function syncGatewayDirectory(agencyId: string): Promise<number> {
  const [carers, keys] = await Promise.all([
    prisma.carer.findMany({
      where: { agencyId, status: { not: "INACTIVE" }, phone: { not: null } },
    }),
    prisma.keyPerson.findMany({
      where: { package: { agencyId }, phone: { not: null } },
      include: { package: true },
    }),
  ]);
  for (const c of carers)
    await sendElementEvent(
      agencyId,
      "gateway",
      "platform.person.updated",
      carerPerson(c),
    );
  for (const k of keys)
    await sendElementEvent(
      agencyId,
      "gateway",
      "platform.person.updated",
      keyPerson(k, k.package.name),
    );
  return carers.length + keys.length;
}

export function personChanged(
  agencyId: string,
  person: ReturnType<typeof carerPerson> | ReturnType<typeof keyPerson>,
): void {
  if (!person.phone) return;
  inBackground(() =>
    sendElementEvent(agencyId, "gateway", "platform.person.updated", person),
  );
}

type PeakCarer = {
  id: string;
  firstName: string;
  lastName: string;
  createdAt: Date;
  aultrumSub?: string | null;
};

/**
 * Who, since when (for work anniversaries) and their Aultrum ID once they've
 * joined in the carer app, so their Chorals move with them (D48). Never
 * anything about the person receiving care.
 */
const peakPerson = (carer: PeakCarer) => ({
  personId: carer.id,
  name: fullName(carer),
  startedAt: carer.createdAt.toISOString(),
  ...(carer.aultrumSub ? { aultrumId: carer.aultrumSub } : {}),
});

export function reportCheckIn(
  agencyId: string,
  carer: PeakCarer,
  shiftId: string,
  minutesLate: number,
): void {
  inBackground(() =>
    sendElementEvent(agencyId, "peak", "platform.clock.in", {
      ...peakPerson(carer),
      shiftId,
      minutesLate: Math.max(0, minutesLate),
    }),
  );
}

/** A completed visit, as work done: not where or who it was for (a Package can be named after the person). */
export function reportShiftCompleted(
  agencyId: string,
  carer: PeakCarer,
  shiftId: string,
): void {
  inBackground(() =>
    sendElementEvent(agencyId, "peak", "platform.shift.completed", {
      ...peakPerson(carer),
      shiftId,
      shiftName: "a visit",
    }),
  );
}

/** A carer picked up an open shift (request approved or offer accepted), for Passionboard goals. */
export function reportShiftPickedUp(
  agencyId: string,
  carer: PeakCarer,
  shiftId: string,
): void {
  inBackground(() =>
    sendElementEvent(agencyId, "peak", "platform.shift.picked_up", {
      ...peakPerson(carer),
      shiftId,
    }),
  );
}

/** A check or training course recorded: a Peak milestone. Training keeps its course name; other checks are named by kind only. */
export function reportCheckCompleted(
  agencyId: string,
  carer: PeakCarer,
  check: {
    id: string;
    kind: "DBS" | "RIGHT_TO_WORK" | "TRAINING" | "REFERENCE";
    name: string;
  },
): void {
  const title =
    check.kind === "TRAINING"
      ? check.name
      : {
          DBS: "DBS check",
          RIGHT_TO_WORK: "Right to work check",
          REFERENCE: "References",
        }[check.kind];
  inBackground(() =>
    sendElementEvent(agencyId, "peak", "platform.check.completed", {
      ...peakPerson(carer),
      checkId: check.id,
      kind: check.kind === "TRAINING" ? "training" : "check",
      title,
    }),
  );
}

/** Praise for a carer: who it was from, never the message (it may mention the person receiving care). */
export function reportPraise(
  agencyId: string,
  carer: PeakCarer,
  praiseId: string,
  from: string,
): void {
  inBackground(() =>
    sendElementEvent(agencyId, "peak", "platform.praise.received", {
      ...peakPerson(carer),
      praiseId,
      from,
    }),
  );
}
