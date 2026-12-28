import { z } from "zod";

import { prisma } from "../db";
import { fmtRange, fmtTime, fullName } from "../format";
import { startCampaign, textCarer } from "../pushbots";
import { id, type Action } from "./action";

export const pushbotActions: Record<string, Action> = {
  fill_by_text: {
    description:
      "fill an open shift by text: the best-placed carers are asked a few at a time, and the first to say yes is booked. Each text uses credits.",
    input: z.object({ shiftId: id }),
    audit: "pushbot.start",
    logged: true,
    describe: async (i, { user }) => {
      const s = await prisma.shift.findFirst({
        where: { id: i.shiftId, agencyId: user.agencyId, status: "OPEN" },
        include: { package: true },
      });
      return s
        ? `Fill ${fmtRange(s.startAt, s.endAt)} at ${s.package.name} by text`
        : null;
    },
    run: async (i, { user }) => {
      const r = await startCampaign(user.agencyId, i.shiftId, user);
      if (!r.ok) return r;
      return {
        ok: true,
        id: i.shiftId,
        message: r.from
          ? `The first texts go at ${fmtTime(r.from)}: texts only go out between 8am and 8pm.`
          : r.offered
            ? `Offered to ${r.offered} carer${r.offered === 1 ? "" : "s"}.`
            : "Nobody could be offered it.",
      };
    },
  },
  text_carer: {
    description:
      "text one carer about shifts, times or arrangements, in the organisation's name. Never health, medication or anything about how someone receiving care is. The answer comes back to the coordinator's inbox. Uses credits.",
    input: z.object({
      carerId: id,
      message: z.string().trim().min(2, "Write the text.").max(400),
    }),
    audit: "pushbot.text",
    target: "Carer",
    describe: async (i, { user }) => {
      const c = await prisma.carer.findFirst({
        where: { id: i.carerId, agencyId: user.agencyId },
      });
      return c ? `Text ${fullName(c)}: "${i.message}"` : null;
    },
    run: async (i, { user }) => {
      const r = await textCarer(user, i.carerId, i.message);
      return r.ok ? { ...r, id: i.carerId } : r;
    },
  },
};
