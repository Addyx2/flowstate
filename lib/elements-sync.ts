// What Flowstate tells the Elements (D37). Gateway gets the people it should
// recognise when they call or text (carers, and Packages' key persons); Peak
// gets the work it scores (check-ins, completed visits, praise). Nothing about
// the person receiving care is sent: praise goes without its message.
import { prisma } from "./db";
import { fullName } from "./format";
import { inBackground, sendElementEvent } from "./elements";

export const carerPerson = (c: { id: string; firstName: string; lastName: string; phone: string | null }) => ({ personId: c.id, name: fullName(c), phone: c.phone, kind: "carer" });
export const keyPerson = (k: { id: string; name: string; phone: string | null }, packageName: string) => ({ personId: `key:${k.id}`, name: k.name, phone: k.phone, kind: "client", organisation: packageName });

/** Sends everyone with a phone number to Gateway, e.g. when it's switched on. Returns how many. */
export async function syncGatewayDirectory(agencyId: string): Promise<number> {
  const [carers, keys] = await Promise.all([
    prisma.carer.findMany({ where: { agencyId, status: { not: "INACTIVE" }, phone: { not: null } } }),
    prisma.keyPerson.findMany({ where: { package: { agencyId }, phone: { not: null } }, include: { package: true } }),
  ]);
  for (const c of carers) await sendElementEvent(agencyId, "gateway", "platform.person.updated", carerPerson(c));
  for (const k of keys) await sendElementEvent(agencyId, "gateway", "platform.person.updated", keyPerson(k, k.package.name));
  return carers.length + keys.length;
}

export function personChanged(agencyId: string, person: ReturnType<typeof carerPerson> | ReturnType<typeof keyPerson>): void {
  if (!person.phone) return;
  inBackground(() => sendElementEvent(agencyId, "gateway", "platform.person.updated", person));
}

export function reportCheckIn(agencyId: string, carer: { id: string; firstName: string; lastName: string }, shiftId: string, minutesLate: number): void {
  inBackground(() => sendElementEvent(agencyId, "peak", "platform.clock.in", { personId: carer.id, name: fullName(carer), shiftId, minutesLate: Math.max(0, minutesLate) }));
}

export function reportShiftCompleted(agencyId: string, carer: { id: string; firstName: string; lastName: string }, shiftId: string, packageName: string): void {
  inBackground(() => sendElementEvent(agencyId, "peak", "platform.shift.completed", { personId: carer.id, name: fullName(carer), shiftId, shiftName: `a visit at ${packageName}` }));
}

/** Praise for a carer: who it was from, never the message (it may mention the person receiving care). */
export function reportPraise(agencyId: string, carer: { id: string; firstName: string; lastName: string }, praiseId: string, from: string): void {
  inBackground(() => sendElementEvent(agencyId, "peak", "platform.praise.received", { personId: carer.id, name: fullName(carer), praiseId, from }));
}
