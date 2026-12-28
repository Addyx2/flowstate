import { z } from "zod";

import {
  addUpdate,
  CATEGORY,
  caseRef,
  openCase,
  setStage,
  setStep,
  STAGE,
} from "../cases";
import { prisma } from "../db";
import { londonTime } from "../time";
import { attempt, id, type Action } from "./action";

const caseOf = (agencyId: string, cid: string) =>
  prisma.incident.findFirst({ where: { id: cid, agencyId } });

export const caseActions: Record<string, Action> = {
  open_case: {
    description:
      "open a Case. Title and summary hold people, times and places only, never clinical or medication detail. careRecordRef is the reference in the care-records system, if they gave one. occurredAt is YYYY-MM-DDTHH:MM, UK time.",
    input: z.object({
      category: z.enum([
        "ATTENDANCE",
        "MEDICATION",
        "SAFEGUARDING",
        "ACCIDENT",
        "COMPLAINT",
        "CONDUCT",
        "ACCESS",
        "OTHER",
      ]),
      severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
      title: z.string().trim().min(3, "Give the case a short title").max(120),
      summary: z.string().trim().max(2000).optional(),
      occurredAt: z.string().max(40).optional(),
      shiftId: id.optional(),
      carerId: id.optional(),
      packageId: id.optional(),
      ownerId: id.optional(),
      careRecordRef: z.string().trim().max(120).optional(),
    }),
    audit: "case.open",
    logged: true,
    describe: async (i) =>
      `Open a ${CATEGORY[i.category as keyof typeof CATEGORY].label.toLowerCase()} case: ${i.title}`,
    run: (i, { user }) =>
      attempt(async () => {
        // "2027-07-01T09:30" is UK time, whatever clock the server keeps.
        const [d, t] = (i.occurredAt ?? "").split("T");
        const at = i.occurredAt ? londonTime(d, t?.slice(0, 5)) : undefined;
        if (at === null)
          return { ok: false, error: "Check when it happened" };
        const c = await openCase(user, {
          category: i.category,
          severity: i.severity,
          title: i.title,
          summary: i.summary ?? null,
          occurredAt: at,
          shiftId: i.shiftId ?? null,
          carerId: i.carerId ?? null,
          packageId: i.packageId ?? null,
          ownerId: i.ownerId ?? null,
          careRecordRef: i.careRecordRef ?? null,
        });
        return { ok: true, message: `Opened ${caseRef(c.number)}.`, id: c.id };
      }),
  },
  case_step: {
    description: "mark a Case step done (or not done).",
    input: z.object({ stepId: id, done: z.boolean() }),
    audit: "case.step",
    target: "Incident",
    describe: async (i, { user }) => {
      const st = await prisma.incidentStep.findFirst({
        where: { id: i.stepId, incident: { agencyId: user.agencyId } },
        include: { incident: true },
      });
      return st
        ? `${i.done ? "Mark done" : "Mark not done"} on ${caseRef(st.incident.number)}: ${st.text}`
        : null;
    },
    run: (i, { user }) =>
      attempt(async () => {
        const step = await setStep(user, i.stepId, i.done);
        return {
          ok: true,
          message: `${caseRef(step.incident.number)}: a step marked ${i.done ? "done" : "not done"}.`,
          id: step.incidentId,
        };
      }),
  },
  case_update: {
    description:
      "add an update to a Case's timeline (people, times and actions only).",
    input: z.object({
      caseId: id,
      update: z.string().trim().min(1, "Write an update.").max(1000),
    }),
    audit: "case.update",
    logged: true,
    describe: async (i, { user }) => {
      const c = await caseOf(user.agencyId, i.caseId);
      return c
        ? `Add to ${caseRef(c.number)}: "${i.update.slice(0, 140)}"`
        : null;
    },
    run: (i, { user }) =>
      attempt(async () => {
        await addUpdate(user, i.caseId, i.update);
        return { ok: true, message: "Update added.", id: i.caseId };
      }),
  },
  case_stage: {
    description:
      "move a Case to REPORTED, INVESTIGATING, ACTION or RESOLVED. Resolving needs an outcome.",
    input: z.object({
      caseId: id,
      stage: z.enum(["REPORTED", "INVESTIGATING", "ACTION", "RESOLVED"], {
        errorMap: () => ({ message: "Choose a stage." }),
      }),
      outcome: z.string().max(1000).optional(),
    }),
    audit: "case.stage",
    logged: true,
    describe: async (i, { user }) => {
      const c = await caseOf(user.agencyId, i.caseId);
      return c
        ? `Move ${caseRef(c.number)} to ${STAGE[i.stage as keyof typeof STAGE].label}${i.outcome ? `: ${i.outcome.slice(0, 120)}` : ""}`
        : null;
    },
    run: (i, { user }) =>
      attempt(async () => {
        const c = await setStage(user, i.caseId, i.stage, i.outcome ?? null);
        return {
          ok: true,
          message: `${caseRef(c.number)} is now ${STAGE[c.stage].label.toLowerCase()}.`,
          id: c.id,
        };
      }),
  },
};
