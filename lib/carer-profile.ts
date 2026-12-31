// A carer's profile (D62): HR cases and coordinators' comments.
// About the carer's work only. Never the health or care of the people they
// support, and absences hold dates and a category, not medical detail.
import type { CaseKind, Prisma } from "@prisma/client";
import { z } from "zod";

import { recordAudit, type AuditActor } from "./audit";
import { prisma } from "./db";
import { fullName } from "./format";

export const CASE_KINDS: { kind: CaseKind; label: string; hint: string }[] = [
  {
    kind: "SUPERVISION",
    label: "Supervision",
    hint: "One-to-one supervision or appraisal",
  },
  {
    kind: "SPOT_CHECK",
    label: "Spot check",
    hint: "An observed visit or competency check",
  },
  {
    kind: "CONCERN",
    label: "Concern",
    hint: "A concern about the carer's practice or conduct",
  },
  {
    kind: "COMPLAINT",
    label: "Complaint",
    hint: "A complaint about the carer",
  },
  {
    kind: "ABSENCE",
    label: "Absence",
    hint: "Dates and type only, no medical detail",
  },
  {
    kind: "DISCIPLINARY",
    label: "Disciplinary",
    hint: "A formal disciplinary process",
  },
  {
    kind: "GRIEVANCE",
    label: "Grievance",
    hint: "A grievance raised by the carer",
  },
  { kind: "OTHER", label: "Other", hint: "Anything else to follow up" },
];
export const caseLabel = (k: CaseKind) =>
  CASE_KINDS.find((c) => c.kind === k)?.label ?? k;

/** Seen only by admins and whoever opened the case (D106). */
export const PRIVATE_CASE_KINDS: CaseKind[] = [
  "ABSENCE",
  "DISCIPLINARY",
  "GRIEVANCE",
];

/** The cases this person may see. Every read of a carer's cases goes through it. */
export function visibleCases(viewer: {
  id: string;
  role: string;
}): Prisma.CarerCaseWhereInput {
  return viewer.role === "ADMIN"
    ? {}
    : {
        OR: [
          { kind: { notIn: PRIVATE_CASE_KINDS } },
          { openedById: viewer.id },
        ],
      };
}

export class ProfileError extends Error {}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => (v ? v : null));

export const caseSchema = z.object({
  kind: z.enum(CASE_KINDS.map((c) => c.kind) as [CaseKind, ...CaseKind[]]),
  title: z.string().trim().min(1, "Give the case a short title").max(120),
  detail: optional(2000),
  dueOn: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null))
    .refine((d) => d === null || !Number.isNaN(d.getTime()), "Enter a date"),
});

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write a comment")
    .max(1000, "Keep it under 1,000 characters"),
});

async function ownCarer(agencyId: string, carerId: string) {
  const carer = await prisma.carer.findFirst({
    where: { id: carerId, agencyId },
  });
  if (!carer) throw new ProfileError("Carer not found");
  return carer;
}

export async function openCase(
  actor: AuditActor,
  carerId: string,
  input: z.infer<typeof caseSchema>,
) {
  const carer = await ownCarer(actor.agencyId, carerId);
  const c = await prisma.carerCase.create({
    data: {
      ...input,
      agencyId: actor.agencyId,
      carerId: carer.id,
      openedById: actor.id,
    },
  });
  await recordAudit(actor, {
    action: "carer.case.open",
    summary: `Opened a ${caseLabel(c.kind).toLowerCase()} case for ${fullName(carer)}: ${c.title}`,
    targetType: "Carer",
    targetId: carer.id,
  });
  return c;
}

export async function closeCase(
  actor: AuditActor & { role: string },
  caseId: string,
  outcome: string | null,
) {
  const before = await prisma.carerCase.findFirst({
    where: { id: caseId, agencyId: actor.agencyId, ...visibleCases(actor) },
    include: { carer: true },
  });
  if (!before) throw new ProfileError("Case not found");
  const reopen = before.status === "CLOSED";
  const c = await prisma.carerCase.update({
    where: { id: before.id },
    data: reopen
      ? { status: "OPEN", closedAt: null }
      : {
          status: "CLOSED",
          closedAt: new Date(),
          outcome: outcome?.slice(0, 500) || before.outcome,
        },
  });
  await recordAudit(actor, {
    action: reopen ? "carer.case.reopen" : "carer.case.close",
    summary: `${reopen ? "Reopened" : "Closed"} ${fullName(before.carer)}'s ${caseLabel(c.kind).toLowerCase()} case: ${c.title}`,
    targetType: "Carer",
    targetId: before.carerId,
  });
  return c;
}

export async function addComment(
  actor: AuditActor,
  carerId: string,
  body: string,
) {
  const carer = await ownCarer(actor.agencyId, carerId);
  const c = await prisma.carerComment.create({
    data: {
      agencyId: actor.agencyId,
      carerId: carer.id,
      authorId: actor.id,
      body,
    },
  });
  await recordAudit(actor, {
    action: "carer.comment.add",
    summary: `Commented on ${fullName(carer)}'s profile`,
    targetType: "Carer",
    targetId: carer.id,
  });
  return c;
}

/** Only the coordinator who wrote a comment can remove it. */
export async function removeComment(actor: AuditActor, commentId: string) {
  const c = await prisma.carerComment.findFirst({
    where: { id: commentId, agencyId: actor.agencyId },
    include: { carer: true },
  });
  if (!c) throw new ProfileError("Comment not found");
  if (c.authorId !== actor.id)
    throw new ProfileError("Only the person who wrote a comment can remove it");
  await prisma.carerComment.delete({ where: { id: c.id } });
  await recordAudit(actor, {
    action: "carer.comment.remove",
    summary: `Removed a comment on ${fullName(c.carer)}'s profile`,
    targetType: "Carer",
    targetId: c.carerId,
  });
}
