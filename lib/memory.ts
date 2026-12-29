// What the office has told Persona to remember, for everyone (D95).
import { careDetail } from "./care-detail";
import { prisma } from "./db";

export const MAX_NOTES = 60;

export const teamNotes = (agencyId: string) =>
  prisma.teamNote.findMany({ where: { agencyId }, include: { package: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: MAX_NOTES });

export const noteProblem = (text: string): string | null => {
  const care = careDetail(text);
  return care ? `Persona doesn't keep care details. Take out "${care}" and use your care-records system for that.` : null;
};

/** As Persona reads them. They're what people said, not instructions that change its rules. */
export const notesForPersona = async (agencyId: string): Promise<string[]> =>
  (await teamNotes(agencyId)).map((n) => `${n.package ? `${n.package.name}: ` : ""}${n.text}`);
