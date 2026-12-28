// Demo data: a fictional home-care agency. Names, places and people are made up.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

import { fillExamples } from "../lib/demo/examples";

const prisma = new PrismaClient();

async function main() {
  // On deploys (SEED_IF_EMPTY=1) only seed a brand-new database; never wipe real data.
  if (process.env.SEED_IF_EMPTY === "1" && (await prisma.agency.count()) > 0) {
    console.log("Database already has data; skipping the demo seed.");
    return;
  }
  if (process.env.RESET_DEMO === "1") {
    // Replace only the demo organisation (found by its admin's sign-in); every other organisation is left alone.
    const demo = await prisma.user.findUnique({
      where: { email: "admin@flowstate.demo" },
      select: { agencyId: true },
    });
    if (demo) {
      // Invoice lines keep their visits from being deleted, so invoices go first.
      await prisma.invoice.deleteMany({ where: { agencyId: demo.agencyId } });
      await prisma.agency.delete({ where: { id: demo.agencyId } });
    }
    console.log(
      demo ? "Removed the old demo organisation." : "No demo organisation yet.",
    );
  } else {
    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.NODE_ENV === "production"
    )
      throw new Error(
        "Refusing to wipe a production database; use RESET_DEMO=1.",
      );
    await prisma.agency.deleteMany();
  }
  const agency = await prisma.agency.create({
    data: { name: "Northfield Home Care" },
  });
  const hash = await bcrypt.hash("flowstate123", 10);
  await prisma.user.createMany({
    data: [
      {
        agencyId: agency.id,
        email: "admin@flowstate.demo",
        name: "Ada Okafor",
        role: "ADMIN",
        passwordHash: hash,
      },
      {
        agencyId: agency.id,
        email: "coordinator@flowstate.demo",
        name: "Tom Bright",
        role: "COORDINATOR",
        passwordHash: hash,
      },
    ],
  });

  const [ada, tom] = await Promise.all(
    ["admin@flowstate.demo", "coordinator@flowstate.demo"].map((email) =>
      prisma.user.findUniqueOrThrow({ where: { email } }),
    ),
  );
  await fillExamples(prisma, agency, ada!, tom!);
  console.log(`Seeded ${agency.name}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
