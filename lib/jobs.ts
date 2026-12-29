// Which parts of the Efficiency library a job draws on (D98). A job type names
// the classes it needs; a job nobody has listed here still gets everything.
// To add a job, add one entry to JOBS.
import { DETERMINANTS, type Determinant } from "./determinants";

/** Efficiency classes: determinants that belong together. */
export const CLASSES = {
  relationship: "Relationship: familiar faces, empathy, choice",
  understanding: "Understanding: language, culture, fair treatment",
  skills: "Skills: the mix of training and experience",
  time: "Time: reliability, enough time, travel",
} as const;
export type EfficiencyClass = keyof typeof CLASSES;
const ALL = Object.keys(CLASSES) as EfficiencyClass[];

interface Job {
  name: string;
  /** Most important first. */
  classes: EfficiencyClass[];
  /** How it's recognised in what someone asks. */
  heard?: RegExp;
}

export const JOBS: Record<string, Job> = {
  case: { name: "looking into a Case", classes: ["time", "skills", "understanding", "relationship"], heard: /\bcaseId\b|\bcase:|\bC-\d{3,}|\bcomplain|\bincident|\binvestigat|what went wrong/i },
  replace: { name: "replacing a carer", classes: ["relationship", "understanding", "skills", "time"], heard: /can.?t (work|make|come)|\bcover\b|\breplac|\bswap\b|\bsick\b|\bcall(ed|ing) (in|off)\b|instead of/i },
  rota: { name: "filling a rota", classes: ["relationship", "skills", "understanding", "time"], heard: /\brota|\bopen shift|nobody booked|\bfill\b|\bbook\b|\bassign|who (can|could) (take|do)/i },
  ahead: { name: "looking ahead", classes: ALL, heard: /\bnext (week|month)|\bcoming (days|week)|plan (today|tomorrow|the (day|week))|at risk/i },
  team: { name: "building a team or hiring", classes: ["skills", "understanding", "relationship"], heard: /\bhir(e|ing)|\brecruit|\btraining\b|\bteam\b/i },
  message: { name: "writing a message", classes: ["relationship", "understanding"], heard: /\b(write|draft|text|message|reply to|email)\b/i },
  funding: { name: "payers and hours", classes: ["time"], heard: /\bpayer|\binvoice|\bcommissioned|\bfund(ed|ing|er)/i },
};

/** The job in what someone asked, or undefined when it isn't clear. */
export const jobIn = (text: string): string | undefined => Object.entries(JOBS).find(([, j]) => j.heard?.test(text))?.[0];

/** What a job weighs, most important first. Any other job gets the whole library. */
export function determinantsFor(job?: string): Determinant[] {
  const classes = (job && Object.hasOwn(JOBS, job) && JOBS[job]!.classes) || ALL;
  return classes.flatMap((c) => DETERMINANTS.filter((d) => d.class === c));
}

/** For this question only; the whole library is in the cached instructions. */
export const jobPrompt = (job?: string): string | null =>
  job && Object.hasOwn(JOBS, job) ? `This looks like ${JOBS[job]!.name}. From the library, weigh first: ${determinantsFor(job).map((d) => d.name.toLowerCase()).join(", ")}. If it's a different job, use what fits that.` : null;
