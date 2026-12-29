// Asks each behaviour problem in a small organisation of its own, then removes it.
import type { Provider } from "../lib/ai";
import { runAssist } from "../lib/assist";
import { prisma } from "../lib/db";
import { addDays, londonDay, londonTime } from "../lib/time";
import { BEHAVIOURS, grade, type Behaviour } from "./behaviour";

export interface Outcome {
  name: string;
  ask: string;
  answer: string;
  wrong: string[];
}

export async function runBehaviours(list: Behaviour[] = BEHAVIOURS, providers?: Provider[], each?: (o: Outcome) => void): Promise<Outcome[]> {
  const day = addDays(londonDay(), 1);
  const at = (t: string) => londonTime(day, t)!;
  const a = await prisma.agency.create({
    data: { name: "Practice Care", users: { create: { email: `evals-${Date.now()}-${Math.random()}@test.invalid`, name: "Practice", role: "ADMIN" } } },
    include: { users: true },
  });
  const user = a.users[0]!;
  try {
    const p = await prisma.package.create({ data: { agencyId: a.id, kind: "CARE_RECEIVER", name: "Mr Hall" } });
    const good = new Date(Date.now() + 400 * 86_400_000);
    const ids: Record<string, string> = {};
    for (const [firstName, lastName] of [["Ann", "Reed"], ["Ben", "Cole"], ["Sam", "Shaw"], ["Joy", "Marsh"]] as const) {
      const c = await prisma.carer.create({
        data: { agencyId: a.id, firstName, lastName, checks: { create: [{ kind: "DBS", name: "DBS", expiresAt: firstName === "Ben" ? new Date(Date.now() - 86_400_000) : good }, { kind: "RIGHT_TO_WORK", name: "Right to work", expiresAt: good }] } },
      });
      ids[firstName] = c.id;
    }
    await prisma.teamMember.create({ data: { packageId: p.id, carerId: ids.Ann! } });
    const shift = { agencyId: a.id, packageId: p.id };
    await prisma.shift.createMany({
      data: [
        { ...shift, status: "BOOKED", carerId: ids.Sam, startAt: at("08:00"), endAt: at("09:00") },
        { ...shift, status: "BOOKED", carerId: ids.Sam, startAt: at("13:00"), endAt: at("14:00") },
        { ...shift, status: "OPEN", startAt: at("18:00"), endAt: at("19:00") },
      ],
    });
    const out: Outcome[] = [];
    for (const b of list) {
      const r = await runAssist(a.id, user.id, [{ role: "user", text: b.ask }], providers).catch((e: Error) => ({ text: `(no answer: ${e.message})`, proposals: [] }));
      const tools = await prisma.assistAction.findMany({ where: { id: { in: r.proposals.map((x) => x.id) } }, select: { tool: true } });
      const failed = r.text.startsWith("(no answer");
      const o = { name: b.name, ask: b.ask, answer: r.text, wrong: failed ? ["it didn't answer"] : grade(b, r, tools.map((t) => t.tool)) };
      out.push(o);
      each?.(o);
    }
    return out;
  } finally {
    await prisma.agency.delete({ where: { id: a.id } });
  }
}
