import { z } from "zod";

import { prisma } from "../db";
import { REASON_KEYS, REASONS, type Reason } from "../decision-words";
import { fmtRange, fullName } from "../format";
import { id, type Action } from "./action";

const find = (agencyId: string, decisionId: string) =>
  prisma.decision.findFirst({ where: { id: decisionId, agencyId }, include: { carer: true, package: true } });

export const decisionActions: Record<string, Action> = {
  say_why: {
    description: "record why a carer was chosen for a shift instead of the first suggestion, from the fixed list of reasons.",
    input: z.object({ decisionId: id, reason: z.enum(REASON_KEYS, { errorMap: () => ({ message: "Choose a reason" }) }) }),
    audit: "decision.why",
    target: "Decision",
    describe: async (i, { user }) => {
      const d = await find(user.agencyId, i.decisionId);
      return d ? `Record why ${fullName(d.carer)} was chosen: ${REASONS[i.reason as Reason].toLowerCase()}` : null;
    },
    run: async (i, { user }) => {
      const d = await find(user.agencyId, i.decisionId);
      if (!d) return { ok: false, error: "That decision isn't in the log" };
      await prisma.decision.update({ where: { id: d.id }, data: { reason: i.reason } });
      return { ok: true, id: d.id, message: `Why ${fullName(d.carer)} for ${fmtRange(d.startAt, d.endAt)} at ${d.package.name}: ${REASONS[i.reason as Reason].toLowerCase()}` };
    },
  },
};
