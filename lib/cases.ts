import type {
  IncidentCategory,
  IncidentSeverity,
  IncidentStage,
  Prisma,
} from "@prisma/client";

import { recordAudit } from "./audit";
import { prisma } from "./db";
import { fmtRange, fullName } from "./format";

/**
 * Cases (D72): incidents a provider coordinates from report to resolution.
 * Flowstate holds who, when, which visit, who owns it, the steps and the
 * outcome — never clinical or medication detail, which stays in the
 * provider's care-records system (docs/scope.md). Steps are prompts the
 * provider can change; they never claim to meet a regulation.
 */

export { CATEGORY, SEVERITY, STAGE, STAGES, STEPS } from "./case-kinds";
import { CATEGORY, SEVERITY, STAGE, STEPS } from "./case-kinds";

type Actor = { id: string; agencyId: string; email: string };

export interface NewCase {
  category: IncidentCategory;
  severity?: IncidentSeverity;
  title: string;
  summary?: string | null;
  occurredAt?: Date;
  packageId?: string | null;
  carerId?: string | null;
  shiftId?: string | null;
  ownerId?: string | null;
  careRecordRef?: string | null;
  dueOn?: Date | null;
}

export const caseRef = (n: number) => `C-${String(n).padStart(4, "0")}`;

/** Opens a Case with its starting steps. Links are checked against the organisation. */
export async function openCase(actor: Actor, input: NewCase) {
  const a = actor.agencyId;
  const [shift, carer, pkg, owner] = await Promise.all([
    input.shiftId
      ? prisma.shift.findFirst({ where: { id: input.shiftId, agencyId: a } })
      : null,
    input.carerId
      ? prisma.carer.findFirst({ where: { id: input.carerId, agencyId: a } })
      : null,
    input.packageId
      ? prisma.package.findFirst({
          where: { id: input.packageId, agencyId: a },
        })
      : null,
    input.ownerId
      ? prisma.user.findFirst({
          where: { id: input.ownerId, agencyId: a, deactivatedAt: null },
        })
      : null,
  ]);
  if (
    (input.shiftId && !shift) ||
    (input.carerId && !carer) ||
    (input.packageId && !pkg) ||
    (input.ownerId && !owner)
  )
    throw new Error("Choose from the lists.");

  // A visit brings its Package and carer with it.
  const data = {
    category: input.category,
    severity: input.severity ?? "MEDIUM",
    title: input.title.trim().slice(0, 120),
    summary: input.summary?.trim().slice(0, 2000) || null,
    occurredAt: input.occurredAt ?? shift?.startAt ?? new Date(),
    packageId: pkg?.id ?? shift?.packageId ?? null,
    carerId: carer?.id ?? shift?.carerId ?? null,
    shiftId: shift?.id ?? null,
    ownerId: owner?.id ?? actor.id,
    reportedById: actor.id,
    careRecordRef: input.careRecordRef?.trim().slice(0, 120) || null,
    dueOn: input.dueOn ?? null,
  } satisfies Partial<Prisma.IncidentUncheckedCreateInput>;

  // The next number for this organisation; retried if two open at once.
  for (let attempt = 0; ; attempt++) {
    const last = await prisma.incident.findFirst({
      where: { agencyId: a },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    try {
      const created = await prisma.incident.create({
        data: {
          ...data,
          agencyId: a,
          number: (last?.number ?? 0) + 1,
          steps: {
            create: STEPS[input.category].map((text, order) => ({
              text,
              order,
            })),
          },
          entries: {
            create: {
              authorId: actor.id,
              kind: "OPENED",
              body: `Reported: ${CATEGORY[input.category].label}, ${SEVERITY[data.severity].toLowerCase()} severity`,
            },
          },
        },
      });
      await recordAudit(actor, {
        action: "case.open",
        summary: `Opened ${caseRef(created.number)}: ${created.title}`,
        targetType: "Incident",
        targetId: created.id,
      });
      return created;
    } catch (e) {
      if (attempt < 3 && (e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
}

async function own(actor: Actor, id: string) {
  const c = await prisma.incident.findFirst({
    where: { id, agencyId: actor.agencyId },
  });
  if (!c) throw new Error("That case isn't here.");
  return c;
}

/** Moves a Case to a stage. Resolving needs an outcome. */
export async function setStage(
  actor: Actor,
  id: string,
  stage: IncidentStage,
  outcome?: string | null,
) {
  const c = await own(actor, id);
  if (stage === "RESOLVED" && !(outcome?.trim() || c.outcome))
    throw new Error("Say how it was resolved.");
  if (c.stage === stage && !outcome) return c;
  const updated = await prisma.incident.update({
    where: { id },
    data: {
      stage,
      resolvedAt: stage === "RESOLVED" ? new Date() : null,
      ...(outcome?.trim() ? { outcome: outcome.trim().slice(0, 1000) } : {}),
    },
  });
  await prisma.incidentEntry.create({
    data: {
      incidentId: id,
      authorId: actor.id,
      kind: "STAGE",
      body: `${STAGE[c.stage].label} → ${STAGE[stage].label}${outcome?.trim() ? `: ${outcome.trim().slice(0, 300)}` : ""}`,
    },
  });
  await recordAudit(actor, {
    action: "case.stage",
    summary: `${caseRef(c.number)} moved to ${STAGE[stage].label}`,
    targetType: "Incident",
    targetId: id,
  });
  return updated;
}

/** Ticks or unticks a step. */
export async function setStep(actor: Actor, stepId: string, done: boolean) {
  const step = await prisma.incidentStep.findFirst({
    where: { id: stepId, incident: { agencyId: actor.agencyId } },
    include: { incident: true },
  });
  if (!step) throw new Error("That step isn't here.");
  if (!!step.doneAt === done) return step;
  await prisma.incidentStep.update({
    where: { id: stepId },
    data: {
      doneAt: done ? new Date() : null,
      doneById: done ? actor.id : null,
    },
  });
  await prisma.incidentEntry.create({
    data: {
      incidentId: step.incidentId,
      authorId: actor.id,
      kind: "STEP",
      body: `${done ? "Done" : "Not done"}: ${step.text}`,
    },
  });
  await prisma.incident.update({
    where: { id: step.incidentId },
    data: { updatedAt: new Date() },
  });
  return step;
}

export async function addStep(actor: Actor, id: string, text: string) {
  await own(actor, id);
  const clean = text.trim().slice(0, 200);
  if (!clean) throw new Error("Write the step.");
  const last = await prisma.incidentStep.findFirst({
    where: { incidentId: id },
    orderBy: { order: "desc" },
  });
  return prisma.incidentStep.create({
    data: { incidentId: id, text: clean, order: (last?.order ?? -1) + 1 },
  });
}

export async function addUpdate(actor: Actor, id: string, body: string) {
  const c = await own(actor, id);
  const clean = body.trim().slice(0, 1000);
  if (!clean) throw new Error("Write an update.");
  const entry = await prisma.incidentEntry.create({
    data: { incidentId: id, authorId: actor.id, kind: "NOTE", body: clean },
  });
  await prisma.incident.update({
    where: { id },
    data: { updatedAt: new Date() },
  });
  await recordAudit(actor, {
    action: "case.update",
    summary: `Added an update to ${caseRef(c.number)}`,
    targetType: "Incident",
    targetId: id,
  });
  return entry;
}

export async function setDetails(
  actor: Actor,
  id: string,
  input: {
    ownerId?: string | null;
    severity?: IncidentSeverity;
    careRecordRef?: string | null;
    dueOn?: Date | null;
  },
) {
  const c = await own(actor, id);
  if (
    input.ownerId &&
    !(await prisma.user.findFirst({
      where: {
        id: input.ownerId,
        agencyId: actor.agencyId,
        deactivatedAt: null,
      },
    }))
  )
    throw new Error("Choose from the list.");
  const updated = await prisma.incident.update({
    where: { id },
    data: {
      ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
      ...(input.careRecordRef !== undefined
        ? { careRecordRef: input.careRecordRef?.trim().slice(0, 120) || null }
        : {}),
      ...(input.dueOn !== undefined ? { dueOn: input.dueOn } : {}),
    },
  });
  await recordAudit(actor, {
    action: "case.details",
    summary: `Changed the details of ${caseRef(c.number)}`,
    targetType: "Incident",
    targetId: id,
  });
  return updated;
}

export const caseInclude = {
  package: { select: { id: true, name: true } },
  carer: { select: { id: true, firstName: true, lastName: true } },
  shift: { select: { id: true, startAt: true, endAt: true } },
  owner: { select: { id: true, name: true } },
  reportedBy: { select: { id: true, name: true } },
} satisfies Prisma.IncidentInclude;

/** A Case in plain words, for Associate. No clinical detail exists to share. */
export async function caseForAssociate(agencyId: string, id: string) {
  const c = await prisma.incident.findFirst({
    where: { id, agencyId },
    include: {
      ...caseInclude,
      steps: { orderBy: { order: "asc" } },
      entries: {
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { author: { select: { name: true } } },
      },
    },
  });
  if (!c) return null;
  return {
    caseId: c.id,
    ref: caseRef(c.number),
    category: CATEGORY[c.category].label,
    severity: SEVERITY[c.severity],
    stage: STAGE[c.stage].label,
    title: c.title,
    summary: c.summary,
    occurred: c.occurredAt.toISOString(),
    package: c.package?.name ?? null,
    carer: c.carer ? fullName(c.carer) : null,
    carerId: c.carerId,
    shift: c.shift
      ? { shiftId: c.shift.id, when: fmtRange(c.shift.startAt, c.shift.endAt) }
      : null,
    owner: c.owner?.name ?? null,
    careRecordRef: c.careRecordRef,
    due: c.dueOn?.toISOString().slice(0, 10) ?? null,
    outcome: c.outcome,
    steps: c.steps.map((s) => ({
      stepId: s.id,
      text: s.text,
      done: !!s.doneAt,
    })),
    timeline: c.entries.map((e) => ({
      when: e.createdAt.toISOString(),
      who: e.author?.name ?? null,
      what: e.body,
    })),
  };
}

export async function openCasesForAssociate(agencyId: string) {
  const cases = await prisma.incident.findMany({
    where: { agencyId, stage: { not: "RESOLVED" } },
    include: { ...caseInclude, steps: true },
    orderBy: [{ severity: "desc" }, { occurredAt: "asc" }],
    take: 40,
  });
  return cases.map((c) => ({
    caseId: c.id,
    ref: caseRef(c.number),
    title: c.title,
    category: CATEGORY[c.category].label,
    severity: SEVERITY[c.severity],
    stage: STAGE[c.stage].label,
    package: c.package?.name ?? null,
    carer: c.carer ? fullName(c.carer) : null,
    owner: c.owner?.name ?? null,
    stepsDone: `${c.steps.filter((s) => s.doneAt).length}/${c.steps.length}`,
    due: c.dueOn?.toISOString().slice(0, 10) ?? null,
  }));
}
