import { prisma } from "../db";
import { nextTextingTime } from "../time";

// Whether an organisation is someone's demo (D84): see lib/demo/index.ts. Kept
// apart so anything can ask.

/** The number a demo says it texts from: one Ofcom keeps for drama, so it's nobody's. */
export const DEMO_NUMBER = "+447700900888";
export const NOT_IN_DEMO =
  "That's switched off in your demo, so nothing here touches anything real.";
/** Email addresses in a demo end with this, which can never receive anything. */
export const DEMO_EMAIL = "@demo.invalid";

/** The real organisation of whoever this demo belongs to, or null when it isn't one. */
export async function demoHome(agencyId: string): Promise<string | null> {
  const a = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { demoFor: { select: { agencyId: true } } },
  });
  return a?.demoFor?.agencyId ?? null;
}
export const isDemo = async (agencyId: string): Promise<boolean> =>
  (await demoHome(agencyId)) !== null;

/** When texts may next go. A demo texts nobody, so it can be shown at any hour. */
export const textingFrom = async (
  agencyId: string,
  at: Date = new Date(),
): Promise<Date> => ((await isDemo(agencyId)) ? at : nextTextingTime(at));
