import { Prisma } from "@prisma/client";

import { prisma } from "../db";
import { fillExamples } from "./examples";
import { DEMO_EMAIL } from "./is";

// A demo (D84, after Tenurage): an organisation of its own, filled with
// made-up examples, for an admin to show people round. It belongs to one
// person, the only one who can get in, by opening it from their own account.
// It shares nothing with their real organisation, except that what Assist
// costs in it comes out of the real one's credits.
//
// Nothing it does reaches anyone: texts are kept as if they'd been sent
// (lib/sms.ts), nothing is emailed (lib/email.ts), and it can't buy a number,
// pay, connect an add-on or let anyone else in.

export interface DemoOwner {
  id: string;
  name: string;
  sessionVersion: number;
}

const viewerEmail = (ownerId: string) => `you-${ownerId}${DEMO_EMAIL}`;

/** Their demo, made now if they haven't one. Their own sign-in is the only way in, and ends with it. */
export async function openDemo(
  owner: DemoOwner,
): Promise<{ id: string; sessionVersion: number }> {
  const email = viewerEmail(owner.id);
  if (!(await prisma.user.findUnique({ where: { email } })))
    await makeDemo(owner);
  return prisma.user.update({
    where: { email },
    data: { sessionVersion: owner.sessionVersion },
    select: { id: true, sessionVersion: true },
  });
}

/** Clears their demo and fills a new one, with dates from today. */
export async function restartDemo(owner: DemoOwner) {
  const old = await prisma.agency.findUnique({
    where: { demoForId: owner.id },
    select: { id: true },
  });
  if (old) {
    // Invoice lines keep their visits from being deleted, so invoices go first.
    await prisma.invoice.deleteMany({ where: { agencyId: old.id } });
    await prisma.agency.deleteMany({
      where: { id: old.id, demoForId: owner.id },
    });
  }
  return openDemo(owner);
}

async function makeDemo(owner: DemoOwner): Promise<void> {
  let agencyId = "";
  try {
    // No passwords, so nobody can sign in to these.
    const agency = await prisma.agency.create({
      data: {
        name: "Northfield Home Care",
        demoForId: owner.id,
        pushbot: { create: { enabled: true } },
        users: {
          create: [
            { email: viewerEmail(owner.id), name: owner.name, role: "ADMIN" },
            {
              email: `tom-${owner.id}${DEMO_EMAIL}`,
              name: "Tom Bright",
              role: "COORDINATOR",
            },
          ],
        },
      },
      include: { users: true },
    });
    agencyId = agency.id;
    await fillExamples(
      prisma,
      agency,
      agency.users.find((u) => u.role === "ADMIN")!,
      agency.users.find((u) => u.role !== "ADMIN")!,
    );
  } catch (error) {
    // Pressed twice: the other one is filling it.
    if (
      !agencyId &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return;
    if (agencyId)
      await prisma.agency.deleteMany({
        where: { id: agencyId, demoForId: owner.id },
      });
    throw error;
  }
}
