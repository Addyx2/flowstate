"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { recordAudit } from "@/lib/audit";
import { SESSION_COOKIE, setSessionCookie, verifyPassword } from "@/lib/auth";
import { sharedDemoRefused } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { DEMO_CLOSED, passwordProblem, tooManyAttempts, WRONG_PASSWORD } from "@/lib/password-check";
import { isOfficeRole } from "@/lib/permissions";
import { safeNextPath } from "@/lib/url";

export interface LoginState {
  error?: string;
  email?: string;
}

const loginSchema = z.object({
  email: z.string().trim().email("Enter your work email"),
  password: z.string().min(1, "Enter your password"),
});

// Compared against for unknown emails so timing doesn't reveal which exist.
const DUMMY_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8.wjv1yUuRcIKAv8nh9Z3jO0Hn0V3K";

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const typedEmail = String(formData.get("email") ?? "");
  const fail = (error: string): LoginState => ({ error, email: typedEmail });
  const blocked = await tooManyAttempts();
  if (blocked) return fail(blocked);
  const parsed = loginSchema.safeParse({ email: typedEmail, password: formData.get("password") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check your details and try again");

  if (sharedDemoRefused(parsed.data.email)) return fail(DEMO_CLOSED);
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() }, include: { agency: { select: { requireTwoStep: true } } } });
  if (!user) {
    await verifyPassword(parsed.data.password, DUMMY_HASH);
    return fail(WRONG_PASSWORD);
  }
  const problem = await passwordProblem(user, parsed.data.password);
  if (problem) return fail(problem);
  if (!isOfficeRole(user.role)) return fail("Carers use the Aultrum carer app, not this site.");
  if (user.agency.requireTwoStep) return fail("Your organisation signs in with Aultrum ID and two-step. Use the Aultrum ID button.");

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null } });
  await recordAudit(user, { action: "auth.login", summary: "Signed in", targetType: "User", targetId: user.id });
  await setSessionCookie(user);
  redirect(safeNextPath(String(formData.get("next") ?? "")) ?? "/watchboard");
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
