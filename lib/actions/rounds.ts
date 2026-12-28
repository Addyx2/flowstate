import { z } from "zod";

import { WATCH_TYPES } from "../associate";
import { prisma } from "../db";
import { fullName } from "../format";
import { objectLabel } from "../objects";
import { createRoutine, createTask, createWatch } from "../rounds";
import { parseTime } from "../schedule";
import { day, id, type Action } from "./action";

const about = {
  objectKind: z
    .enum(["shift", "case", "carer", "package", "rota", "request"])
    .optional(),
  objectId: id.optional(),
};

export const roundActions: Record<string, Action> = {
  round_task: {
    description:
      "add a task to the coordinator's Rounds. dueOn YYYY-MM-DD. objectKind and objectId if it's about one object.",
    input: z.object({
      title: z.string().trim().min(2, "Say what the task is.").max(160),
      dueOn: day.optional(),
      ...about,
    }),
    audit: "routine.task",
    logged: true,
    describe: async (i, { user }) =>
      `Add to your Rounds: "${i.title}"${i.dueOn ? `, due ${i.dueOn}` : ""}${i.objectKind && i.objectId ? ` (${(await objectLabel(user.agencyId, i.objectKind, i.objectId)) ?? "?"})` : ""}`,
    run: (i, { user }) =>
      createTask(user, {
        title: i.title,
        dueOn: i.dueOn ? new Date(`${i.dueOn}T00:00:00Z`) : null,
        objectKind: i.objectKind ?? null,
        objectId: i.objectId ?? null,
      }),
  },
  round_routine: {
    description:
      "set up a routine on the coordinator's Rounds: Associate runs the prompt on a schedule (read only) and reports. time HH:MM; weekday 0-6 for WEEKLY, as text. emailResult: also email the report (yes unless they say not to). Optional objectKind and objectId.",
    input: z.object({
      name: z.string().trim().min(2, "Name the routine").max(60),
      prompt: z.string().trim().min(5, "Say what Assist should do").max(1000),
      cadence: z.enum(["DAILY", "WEEKDAYS", "WEEKLY"]),
      time: z
        .string()
        .refine((t) => parseTime(t) !== null, "Choose a time like 07:30"),
      weekday: z
        .string()
        .regex(/^[0-6]$/)
        .optional(),
      emailResult: z.boolean().optional(),
      ...about,
    }),
    audit: "routine.create",
    logged: true,
    describe: async (i) =>
      `Add a routine to your Rounds: "${i.name}", ${i.cadence.toLowerCase()} at ${i.time}`,
    run: (i, { user }) =>
      createRoutine(user, {
        name: i.name,
        prompt: i.prompt,
        cadence: i.cadence,
        time: i.time,
        weekday: i.weekday === undefined ? null : Number(i.weekday),
        emailResult: i.emailResult,
        objectKind: i.objectKind ?? null,
        objectId: i.objectId ?? null,
      }),
  },
  round_watch: {
    description:
      "keep a close watch on the coordinator's Rounds, checked every 15 minutes. watchType: NOT_CHECKED_IN (a visit by a carer or at a Package isn't checked in on time; needs carerId or packageId), RAPPORT_UP or RAPPORT_DOWN (needs carerId and packageId), OPEN_SOON (a shift still open within hours; optional packageId), CHECK_EXPIRING (DBS or right to work within days; optional carerId). hours and days as text.",
    input: z.object({
      watchType: z.enum(
        [
          "NOT_CHECKED_IN",
          "RAPPORT_UP",
          "RAPPORT_DOWN",
          "OPEN_SOON",
          "CHECK_EXPIRING",
        ],
        { errorMap: () => ({ message: "Choose what to watch" }) },
      ),
      carerId: id.optional(),
      packageId: id.optional(),
      hours: z
        .string()
        .refine((h) => /^\d{1,3}$/.test(h) && +h >= 1 && +h <= 168, "Choose 1 to 168 hours")
        .optional(),
      days: z
        .string()
        .refine((d) => /^\d{1,3}$/.test(d) && +d >= 1 && +d <= 120, "Choose 1 to 120 days")
        .optional(),
    }),
    audit: "directive.watch",
    logged: true,
    describe: async (i, { user }) => {
      const [c, p] = await Promise.all([
        i.carerId
          ? prisma.carer.findFirst({
              where: { id: i.carerId, agencyId: user.agencyId },
            })
          : null,
        i.packageId
          ? prisma.package.findFirst({
              where: { id: i.packageId, agencyId: user.agencyId },
            })
          : null,
      ]);
      if ((i.carerId && !c) || (i.packageId && !p)) return null;
      const who = [p?.name, c ? fullName(c) : null].filter(Boolean).join(" · ");
      return `Keep a close watch: ${WATCH_TYPES[i.watchType as keyof typeof WATCH_TYPES].label.toLowerCase()}${who ? ` (${who})` : ""}`;
    },
    run: (i, { user }) =>
      createWatch(user, {
        watchType: i.watchType,
        carerId: i.carerId ?? null,
        packageId: i.packageId ?? null,
        hours: i.hours ? Number(i.hours) : null,
        days: i.days ? Number(i.days) : null,
      }),
  },
};
