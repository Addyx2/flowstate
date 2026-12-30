"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AULTRUM_LINK_COOKIE, openCookie, type AultrumIdentity } from "@/lib/aultrum-id";
import { signInWithAultrum, twoStepAllows } from "@/lib/aultrum-signin";
import { prisma } from "@/lib/db";
import { passwordProblem, tooManyAttempts, WRONG_PASSWORD } from "@/lib/password-check";
import { isOfficeRole } from "@/lib/permissions";
import { safeNextPath } from "@/lib/url";

export async function linkAction(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const jar = await cookies();
  const pending = openCookie<AultrumIdentity & { next: string | null }>("aid-link", jar.get(AULTRUM_LINK_COOKIE)?.value);
  if (!pending) redirect("/login?aultrum=expired");
  // Anyone can give Aultrum ID any email, so guesses here are limited like signing in.
  const blocked = await tooManyAttempts();
  if (blocked) return { error: blocked };
  const user = await prisma.user.findUnique({ where: { email: pending.email } });
  if (!user || user.deactivatedAt || !isOfficeRole(user.role)) return { error: "This account can't be linked." };
  const problem = await passwordProblem(user, String(formData.get("password") ?? ""));
  if (problem) return { error: problem === WRONG_PASSWORD ? "Incorrect password" : problem };
  if (!(await twoStepAllows(user.agencyId, pending.twoStep === true))) redirect("/login?aultrum=two-step");
  jar.delete({ name: AULTRUM_LINK_COOKIE, path: "/login" });
  const home = await signInWithAultrum(user, pending.sub, "aultrum_link", pending.twoStep === true);
  redirect(safeNextPath(pending.next) ?? home);
}
