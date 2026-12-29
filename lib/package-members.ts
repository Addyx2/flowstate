// Residents and Patients (D59): the people in a care home or hospice Package.
// Logistics only, see lib/package-types.ts and docs/scope.md.
import type { Package, PackageKind, PackageMember } from "@prisma/client";
import { z } from "zod";

import { recordAudit, type AuditActor } from "./audit";
import { prisma } from "./db";
import { cleanPreference } from "./gender";
import { cleanLanguage } from "./language";
import { MEMBER_LIMITS, packageType } from "./package-types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => (v ? v : null));

const day = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "Enter a date");

export const memberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a preferred name or initials")
    .max(
      MEMBER_LIMITS.name,
      `Keep the name under ${MEMBER_LIMITS.name} characters`,
    ),
  room: optional(MEMBER_LIMITS.room),
  unit: optional(MEMBER_LIMITS.unit),
  language: optional(MEMBER_LIMITS.language),
  startedOn: day,
  /** Preferred carer gender (D64): "Female", "Male" or none. */
  preferredCarerGender: z.string().optional().transform(cleanPreference),
});
export type MemberInput = z.infer<typeof memberSchema>;

export class MemberError extends Error {}

async function ownPackage(agencyId: string, packageId: string) {
  const pkg = await prisma.package.findFirst({
    where: { id: packageId, agencyId },
  });
  if (!pkg) throw new MemberError("Package not found");
  const labels = packageType(pkg.kind).members;
  if (!labels)
    throw new MemberError(
      `A ${packageType(pkg.kind).label.toLowerCase()} Package has no residents or patients`,
    );
  return { pkg, labels };
}

async function ownMember(agencyId: string, memberId: string) {
  const member = await prisma.packageMember.findFirst({
    where: { id: memberId, agencyId },
    include: { package: true },
  });
  if (!member) throw new MemberError("Not found");
  return member;
}

export async function addMember(
  actor: AuditActor,
  packageId: string,
  input: MemberInput,
): Promise<PackageMember> {
  const { pkg, labels } = await ownPackage(actor.agencyId, packageId);
  const member = await prisma.packageMember.create({
    data: { ...input, agencyId: actor.agencyId, packageId: pkg.id },
  });
  await recordAudit(actor, {
    action: "package.member.add",
    summary: `Added ${labels.singular.toLowerCase()} ${member.name} to ${pkg.name}`,
    targetType: "Package",
    targetId: pkg.id,
  });
  return member;
}

export async function updateMember(
  actor: AuditActor,
  memberId: string,
  input: MemberInput,
): Promise<PackageMember> {
  const before = await ownMember(actor.agencyId, memberId);
  const labels = packageType(before.package.kind).members!;
  const member = await prisma.packageMember.update({
    where: { id: before.id },
    data: input,
  });
  await recordAudit(actor, {
    action: "package.member.update",
    summary: `Updated ${labels.singular.toLowerCase()} ${member.name} at ${before.package.name}`,
    targetType: "Package",
    targetId: before.packageId,
  });
  return member;
}

/** Moved out / discharged, or back again (`on` null). Their record stays, marked as left. */
export async function endMember(
  actor: AuditActor,
  memberId: string,
  on: Date | null,
): Promise<PackageMember> {
  const before = await ownMember(actor.agencyId, memberId);
  const labels = packageType(before.package.kind).members!;
  const member = await prisma.packageMember.update({
    where: { id: before.id },
    data: { endedOn: on },
  });
  await recordAudit(actor, {
    action: on ? "package.member.end" : "package.member.return",
    summary: on
      ? `${member.name} ${labels.endedState.toLowerCase()} from ${before.package.name}`
      : `${member.name} is back at ${before.package.name}`,
    targetType: "Package",
    targetId: before.packageId,
  });
  return member;
}

/** Removes someone added by mistake, with their contacts. */
export async function removeMember(
  actor: AuditActor,
  memberId: string,
): Promise<void> {
  const before = await ownMember(actor.agencyId, memberId);
  const labels = packageType(before.package.kind).members!;
  await prisma.packageMember.delete({ where: { id: before.id } });
  await recordAudit(actor, {
    action: "package.member.remove",
    summary: `Removed ${labels.singular.toLowerCase()} ${before.name} from ${before.package.name}`,
    targetType: "Package",
    targetId: before.packageId,
  });
}

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60),
  relationship: optional(40),
  phone: optional(30),
  email: optional(120).refine(
    (v) => !v || z.string().email().safeParse(v).success,
    "Enter a valid email",
  ),
});

/** A resident's or patient's own contact (family, next of kin): a key person of the Package, linked to them. */
export async function addMemberContact(
  actor: AuditActor,
  memberId: string,
  input: z.infer<typeof contactSchema>,
) {
  const member = await ownMember(actor.agencyId, memberId);
  const contact = await prisma.keyPerson.create({
    data: { ...input, packageId: member.packageId, memberId: member.id },
  });
  await recordAudit(actor, {
    action: "keyperson.add",
    summary: `Added ${contact.name} as a contact for ${member.name} at ${member.package.name}`,
    targetType: "Package",
    targetId: member.packageId,
  });
  return contact;
}

/** Who's there now, and who has left, for a Package's page. */
export async function membersOf(pkg: Pick<Package, "id" | "agencyId">) {
  const all = await prisma.packageMember.findMany({
    where: { packageId: pkg.id, agencyId: pkg.agencyId },
    include: { keyPersons: { orderBy: { name: "asc" } } },
  });
  // By unit, then room as people read it ("3" before "12"), then name.
  const text = (v: string | null) => v ?? "\uffff";
  all.sort(
    (a, b) =>
      text(a.unit).localeCompare(text(b.unit)) ||
      text(a.room).localeCompare(text(b.room), "en", { numeric: true }) ||
      a.name.localeCompare(b.name),
  );
  return {
    current: all.filter((m) => !m.endedOn),
    left: all.filter((m) => m.endedOn),
  };
}

/**
 * Changes a Package's type (D60). A type with Residents or Patients can only
 * become another such type while anyone is still there, so nobody is lost.
 */
export async function setPackageKind(
  actor: AuditActor,
  packageId: string,
  kind: PackageKind,
): Promise<Package> {
  const before = await prisma.package.findFirst({
    where: { id: packageId, agencyId: actor.agencyId },
  });
  if (!before) throw new MemberError("Package not found");
  if (before.kind === kind) return before;
  const to = packageType(kind);
  if (!to.members) {
    const here = await prisma.packageMember.count({
      where: { packageId: before.id, endedOn: null },
    });
    if (here) {
      const from = packageType(before.kind).members!;
      throw new MemberError(
        `${here} ${here === 1 ? from.singular.toLowerCase() : from.plural.toLowerCase()} still here: mark them ${from.endedState.toLowerCase()} first`,
      );
    }
  }
  const pkg = await prisma.package.update({
    where: { id: before.id },
    data: { kind },
  });
  await recordAudit(actor, {
    action: "package.kind",
    summary: `Changed ${pkg.name} from ${packageType(before.kind).label} to ${to.label}`,
    targetType: "Package",
    targetId: pkg.id,
  });
  return pkg;
}

/** A Package's preferred carer gender (D64), or none. Suggestions and Pushbots respect it. */
/** The language someone would like to be spoken to in (D98). */
export async function setPackageLanguage(
  actor: AuditActor,
  packageId: string,
  given: string | null,
): Promise<Package> {
  const pkg = await prisma.package.findFirst({
    where: { id: packageId, agencyId: actor.agencyId },
  });
  if (!pkg) throw new MemberError("Package not found");
  const language = cleanLanguage(given);
  const updated = await prisma.package.update({
    where: { id: pkg.id },
    data: { language },
  });
  await recordAudit(actor, {
    action: "package.language",
    summary: language
      ? `${pkg.name} would like to be spoken to in ${language}`
      : `${pkg.name} has no preferred language recorded`,
    targetType: "Package",
    targetId: pkg.id,
  });
  return updated;
}

export async function setPackagePreference(
  actor: AuditActor,
  packageId: string,
  preference: string | null,
): Promise<Package> {
  const pkg = await prisma.package.findFirst({
    where: { id: packageId, agencyId: actor.agencyId },
  });
  if (!pkg) throw new MemberError("Package not found");
  const value = cleanPreference(preference);
  const updated = await prisma.package.update({
    where: { id: pkg.id },
    data: { preferredCarerGender: value },
  });
  await recordAudit(actor, {
    action: "package.preference",
    summary: value
      ? `${pkg.name} prefers a ${value.toLowerCase()} carer`
      : `${pkg.name} has no preferred carer gender`,
    targetType: "Package",
    targetId: pkg.id,
  });
  return updated;
}
