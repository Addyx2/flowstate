"use server";

import { z } from "zod";

import { recordAudit } from "@/lib/audit";
import { hashPassword, requireAdmin, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { geocodePostcodes } from "@/lib/geo";
import { readCarers, type ImportProblem } from "@/lib/import-carers";
import { MIN_PASSWORD } from "@/lib/password";
import { allow, callerIp } from "@/lib/rate-limit";
import { codeMatches, STARTER_ROLES } from "@/lib/signup";

export interface CreateOrgState {
  ok?: boolean;
  error?: string;
  values?: { organisation?: string; name?: string; email?: string };
}

const orgSchema = z.object({
  organisation: z.string().trim().min(2, "Enter your organisation's name").max(80),
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid work email"),
  password: z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters for your password`),
});

export async function createOrganisation(_prev: CreateOrgState, formData: FormData): Promise<CreateOrgState> {
  const values = { organisation: String(formData.get("organisation") ?? ""), name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  if (!(await allow(`signup:${await callerIp()}`, 10, 60 * 60))) return { error: "Too many attempts. Try again in an hour.", values };
  if (!codeMatches(String(formData.get("code") ?? ""))) return { error: "That invite code isn't right. Ask Aultrum for one.", values };
  const parsed = orgSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, values };
  if (await prisma.user.findUnique({ where: { email: parsed.data.email } })) return { error: "An account with this email already exists. Sign in instead.", values };

  const passwordHash = await hashPassword(parsed.data.password);
  const user = await prisma.$transaction(async (tx) => {
    const agency = await tx.agency.create({ data: { name: parsed.data.organisation } });
    await tx.jobRole.createMany({ data: STARTER_ROLES.map((r) => ({ ...r, agencyId: agency.id })) });
    return tx.user.create({ data: { agencyId: agency.id, email: parsed.data.email, name: parsed.data.name, role: "ADMIN", passwordHash, lastLoginAt: new Date() } });
  });
  await recordAudit(user, { action: "agency.create", summary: `Created ${parsed.data.organisation}`, targetType: "Agency", targetId: user.agencyId });
  await setSessionCookie(user);
  return { ok: true };
}

export interface ImportState {
  ok?: boolean;
  imported?: number;
  skipped?: number;
  problems?: ImportProblem[];
  error?: string;
}

/** Adds carers from a pasted list into Onboarding. Existing emails are skipped. */
export async function importCarers(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const text = String(formData.get("csv") ?? "");
  if (text.length > 500_000) return { error: "That list is too long to paste. Split it into smaller parts." };
  const { rows, problems } = readCarers(text);
  if (!rows.length) return { error: problems[0]?.message ?? "No carers found in that list", problems };

  const existing = new Set(
    (await prisma.carer.findMany({ where: { agencyId: admin.agencyId, email: { in: rows.map((r) => r.email).filter((e): e is string => !!e) } }, select: { email: true } })).map((c) => c.email),
  );
  const fresh = rows.filter((r) => !r.email || !existing.has(r.email));
  const coords = await geocodePostcodes(fresh.map((r) => r.postcode ?? "").filter(Boolean));
  await prisma.carer.createMany({
    data: fresh.map((r) => {
      const c = r.postcode ? coords.get(r.postcode.replace(/\s+/g, "")) : undefined;
      return { ...r, agencyId: admin.agencyId, status: "ONBOARDING" as const, lat: c?.lat, lng: c?.lng };
    }),
  });
  await recordAudit(admin, { action: "carer.import", summary: `Imported ${fresh.length} carers`, targetType: "Agency", targetId: admin.agencyId });
  return { ok: true, imported: fresh.length, skipped: rows.length - fresh.length, problems };
}
