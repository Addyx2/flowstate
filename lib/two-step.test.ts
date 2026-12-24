// Needs the database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { twoStepAllows } from "@/lib/aultrum-signin";
import { prisma } from "@/lib/db";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test(
  "an organisation that requires two-step only lets two-step sign-ins in",
  { skip },
  async () => {
    const agency = await prisma.agency.create({
      data: { name: "Two-step test" },
    });
    try {
      assert.equal(
        await twoStepAllows(agency.id, false),
        true,
        "off: password-only Aultrum sign-in is fine",
      );
      await prisma.agency.update({
        where: { id: agency.id },
        data: { requireTwoStep: true },
      });
      assert.equal(await twoStepAllows(agency.id, false), false);
      assert.equal(await twoStepAllows(agency.id, true), true);
    } finally {
      await prisma.agency.delete({ where: { id: agency.id } });
    }
  },
);
