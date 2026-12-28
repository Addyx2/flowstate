// What an Element may ask Flowstate to do (D83). Canvas's module contract: a
// module never writes to a platform's data; it asks for one of these, and
// Flowstate applies its own rules, approvals and audit. Nobody is signed in on
// a phone call, so nothing here books, cancels or reads anything out: it only
// puts a request in front of the office.
import { z } from "zod";

import { recordAudit } from "./audit";
import { prisma } from "./db";
import { ELEMENTS, type ElementModule } from "./elements";
import { fullName } from "./format";
import { sendToInbox } from "./inbox";
import { askToComeOff } from "./shifts";
import { londonTime, addDays } from "./time";

export interface ElementAction {
  /** Asking again with the same id does nothing twice. */
  id: string;
  action: string;
  installation: { id: string; tenantId: string };
  input: Record<string, unknown>;
}
export type ElementActionResult =
  | { ok: true; message: string }
  | { ok: false; status: number; error: string };

const requestCover = z.object({
  /** The carer, as Flowstate sent them to Gateway's directory. */
  personId: z.string().min(1).max(64),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function runElementAction(
  a: ElementAction,
): Promise<ElementActionResult> {
  const agencyId = a.installation.tenantId;
  const install = await prisma.elementInstall.findFirst({
    where: { agencyId, installationId: a.installation.id },
  });
  if (!install)
    return { ok: false, status: 404, error: "Unknown installation" };
  if (install.module !== "gateway" || a.action !== "request_cover")
    return { ok: false, status: 422, error: `Unknown action "${a.action}"` };
  const input = requestCover.safeParse(a.input);
  const from = input.success ? londonTime(input.data.day) : null;
  if (!input.success || !from)
    return {
      ok: false,
      status: 422,
      error: "Send personId and day (YYYY-MM-DD)",
    };
  const carer = await prisma.carer.findFirst({
    where: { id: input.data.personId, agencyId, status: { not: "INACTIVE" } },
  });
  if (!carer) return { ok: false, status: 404, error: "Unknown person" };
  const shifts = await prisma.shift.findMany({
    where: {
      agencyId,
      carerId: carer.id,
      status: "BOOKED",
      startAt: { gte: from, lt: londonTime(addDays(input.data.day, 1))! },
    },
    select: { id: true },
  });
  const by = ELEMENTS[install.module as ElementModule].name;
  const n = await askToComeOff(
    agencyId,
    carer.id,
    shifts.map((s) => s.id),
    `Asked through ${by}`,
  );
  if (n) {
    const what = `${fullName(carer)} asked to come off ${n} visit${n === 1 ? "" : "s"}`;
    await recordAudit(
      { id: null, email: null, agencyId },
      {
        action: "element.request",
        summary: `${what}, through ${by}`,
        targetType: "Carer",
        targetId: carer.id,
      },
    );
    await sendToInbox(agencyId, {
      key: `cover:${carer.id}`,
      from: "gateway",
      title: what,
      body: "Approve it in Requests and the visits open again, ready to fill. They're still booked until you do.",
      href: "/shifts/requests",
      urgent: true,
      email: "office",
    });
  }
  return {
    ok: true,
    message: "The office has the request. They're still booked until it's confirmed.",
  };
}
