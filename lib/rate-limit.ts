// Fixed-window rate limits kept in the database, so they hold across
// serverless instances. Used on public links, sign-in and sign-up.
import { headers } from "next/headers";

import { prisma } from "./db";

/**
 * Counts this attempt and says whether it's within `limit` for the current
 * window. One atomic statement: concurrent calls can't both slip through.
 * Fails open (allows) if the database can't be reached.
 */
export async function allow(
  key: string,
  limit: number,
  windowSecs: number,
  now = new Date(),
): Promise<boolean> {
  const windowStart = new Date(
    Math.floor(now.getTime() / (windowSecs * 1000)) * windowSecs * 1000,
  );
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "windowStart", "count") VALUES (${key}, ${windowStart}, 1)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."windowStart" = EXCLUDED."windowStart" THEN "RateLimit"."count" + 1 ELSE 1 END,
        "windowStart" = EXCLUDED."windowStart"
      RETURNING "count"`;
    return (rows[0]?.count ?? 1) <= limit;
  } catch (error) {
    console.error("rate limit check failed", error);
    return true;
  }
}

/** The caller's IP, for per-IP limits. */
export async function callerIp(): Promise<string> {
  try {
    const h = await headers();
    return (
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      "unknown"
    );
  } catch {
    return "unknown";
  }
}
