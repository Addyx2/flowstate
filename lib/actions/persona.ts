import { z } from "zod";

import { prisma } from "../db";
import { MAX_NOTES, noteProblem } from "../memory";
import { AMOUNTS, readTuning, TUNABLE, TUNABLES, type Tunable } from "../tuning";
import { id, type Action } from "./action";

const noteOf = (agencyId: string, noteId: string) => prisma.teamNote.findFirst({ where: { id: noteId, agencyId } });

export const personaActions: Record<string, Action> = {
  remember: {
    description:
      "remember something about how the office works, for everyone in it: arrangements, contacts and preferences about people and times. One plain sentence. packageId if it's about one Package. Never health, needs, medication or how someone receiving care is.",
    input: z.object({ text: z.string().trim().min(3, "Write what to remember").max(240, "Keep it to a sentence or two"), packageId: id.optional() }),
    audit: "memory.add",
    target: "TeamNote",
    describe: async (i, { user }) => {
      if (noteProblem(i.text)) return null;
      const p = i.packageId ? await prisma.package.findFirst({ where: { id: i.packageId, agencyId: user.agencyId } }) : null;
      return i.packageId && !p ? null : `Remember for everyone${p ? `, about ${p.name}` : ""}: "${i.text}"`;
    },
    run: async (i, { user }) => {
      const problem = noteProblem(i.text);
      if (problem) return { ok: false, error: problem };
      if (i.packageId && !(await prisma.package.findFirst({ where: { id: i.packageId, agencyId: user.agencyId } }))) return { ok: false, error: "Package not found" };
      if ((await prisma.teamNote.count({ where: { agencyId: user.agencyId } })) >= MAX_NOTES) return { ok: false, error: `Persona remembers up to ${MAX_NOTES} things. Remove one first` };
      const by = await prisma.user.findUnique({ where: { id: user.id }, select: { name: true } });
      const n = await prisma.teamNote.create({ data: { agencyId: user.agencyId, packageId: i.packageId, text: i.text, byName: by?.name ?? "The office" } });
      return { ok: true, id: n.id, message: `Persona will remember: "${i.text}"` };
    },
  },
  forget: {
    description: "forget something the office asked to be remembered. noteId from team_memory.",
    input: z.object({ noteId: id }),
    audit: "memory.remove",
    target: "TeamNote",
    describe: async (i, { user }) => {
      const n = await noteOf(user.agencyId, i.noteId);
      return n ? `Forget: "${n.text}"` : null;
    },
    run: async (i, { user }) => {
      const n = await noteOf(user.agencyId, i.noteId);
      if (!n) return { ok: false, error: "That's already gone" };
      await prisma.teamNote.delete({ where: { id: n.id } });
      return { ok: true, id: n.id, message: `Persona has forgotten: "${n.text}"` };
    },
  },
  tune_suggestions: {
    description: "change how much carer suggestions weigh travel, rapport or sharing hours out.",
    input: z.object({ what: z.enum(TUNABLES), amount: z.enum(AMOUNTS) }),
    audit: "memory.tune",
    target: "Agency",
    admin: true,
    describe: async (i) => `Weigh ${TUNABLE[i.what as Tunable]} ${i.amount === "normal" ? "as normal" : i.amount} when suggesting carers`,
    run: async (i, { user }) => {
      const what = i.what as Tunable;
      const a = await prisma.agency.findUniqueOrThrow({ where: { id: user.agencyId }, select: { suggestTuning: true } });
      await prisma.agency.update({ where: { id: user.agencyId }, data: { suggestTuning: { ...readTuning(a.suggestTuning), [what]: { amount: i.amount, since: new Date().toISOString() } } } });
      return { ok: true, id: user.agencyId, message: `Suggestions now weigh ${TUNABLE[what]} ${i.amount === "normal" ? "as normal" : i.amount}` };
    },
  },
};
