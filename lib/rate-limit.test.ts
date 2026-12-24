// Needs the database (DATABASE_URL).
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db";

import { allow } from "./rate-limit";

const skip = !process.env.DATABASE_URL;
after(() => prisma.$disconnect());

test(
  "allows up to the limit in a window, then resets in the next",
  { skip },
  async () => {
    const key = `test:${Date.now()}`;
    const t = new Date("2026-11-29T10:00:05Z");
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await allow(key, 3, 60, t));
    assert.deepEqual(results, [true, true, true, false]);
    assert.equal(
      await allow(key, 3, 60, new Date("2026-11-29T10:01:01Z")),
      true,
      "next window",
    );
    // Concurrent calls can't all slip through.
    const burst = await Promise.all(
      Array.from({ length: 10 }, () => allow(`${key}:burst`, 3, 60, t)),
    );
    assert.equal(burst.filter(Boolean).length, 3);
    await prisma.rateLimit.deleteMany({ where: { key: { startsWith: key } } });
  },
);
