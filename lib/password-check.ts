import type { User } from "@prisma/client";

import { recordAudit } from "./audit";
import { verifyPassword } from "./auth";
import {
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  sharedDemoRefused,
} from "./constants";
import { prisma } from "./db";
import { allow, callerIp } from "./rate-limit";

// Every page that takes a Flowstate password checks it here, so guessing on
// one counts on all of them.

export const WRONG_PASSWORD = "Incorrect email or password";
export const DEMO_CLOSED =
  "The shared demo has closed. Sign in to your own account and choose Demo.";

/** Whether this address may try another password. Gives back what to tell them if not. */
export async function tooManyAttempts(): Promise<string | null> {
  return (await allow(`login:${await callerIp()}`, 30, 15 * 60))
    ? null
    : "Too many sign-in attempts from here. Try again in a few minutes.";
}

/** Checks a password, locking the account after too many wrong ones. Gives back what to tell them, or null when it's right. */
export async function passwordProblem(
  user: User,
  password: string,
): Promise<string | null> {
  if (sharedDemoRefused(user.email)) return DEMO_CLOSED;
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    return `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
  }
  if (await verifyPassword(password, user.passwordHash))
    return user.deactivatedAt ? WRONG_PASSWORD : null;
  // Counted by the database, so guesses sent at once all count.
  const { failedLoginCount } = await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: { increment: 1 } },
    select: { failedLoginCount: true },
  });
  if (failedLoginCount >= MAX_FAILED_LOGINS) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60_000),
      },
    });
    await recordAudit(user, {
      action: "auth.locked",
      summary: `Sign-in locked for ${LOCKOUT_MINUTES} minutes`,
      targetType: "User",
      targetId: user.id,
    });
  }
  return WRONG_PASSWORD;
}
