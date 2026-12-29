// Persona's Efficiency library (D98): the determinants of quality care. It
// extends the four Aultrum Layers, which are the foundation, with what else
// shapes how care goes. It has no page. It's what Persona knows, and uses to
// qualify a choice, measure how things are, act early and add to a person's
// judgement: for any job. Which
// classes a job draws on is in lib/jobs.ts.
//
// A new determinant goes here first. Then, where Flowstate can see it, into:
//   choosing a carer   lib/shifts.ts (suggestCarers)
//   looking into a Case lib/investigate.ts
//   looking ahead      lib/look-ahead.ts
//   measuring          lib/efficiency.ts
import type { FieldId } from "./efficiency";
import type { EfficiencyClass } from "./jobs";
import type { LayerId } from "./qualifiers";

export type DeterminantId = "familiar_faces" | "skill_mix" | "ethnic_barriers" | "empathy" | "reliability" | "time" | "travel" | "choice";

export interface Determinant {
  id: DeterminantId;
  /** Its class: jobs draw on classes (lib/jobs.ts). */
  class: EfficiencyClass;
  name: string;
  /** The Layer it builds on. */
  extends: LayerId;
  means: string;
  /** Used when filling a rota or replacing a carer. */
  choosing: string;
  /** Used when looking into a Case. */
  investigating: string;
  /** What it can't tell, or mustn't be used for. */
  limits: string;
  evidence: string;
  sources: string[];
  measuredBy: FieldId[];
}

const NICE_HOME = "https://www.nice.org.uk/guidance/NG21/chapter/recommendations";

export const DETERMINANTS: Determinant[] = [
  {
    id: "familiar_faces",
    class: "relationship",
    name: "Familiar faces",
    extends: "rapport",
    means: "The same few carers, so nobody has to explain themselves again to a stranger.",
    choosing: "Prefer someone they know, then someone already going there that week.",
    investigating: "Was it the carer's first visit, and how many different carers had been lately?",
    limits: "New isn't wrong. Everyone's first visit is with a stranger; an introduction helps.",
    evidence: "NICE asks for a consistent team. A 2024 US study of 3,864 people linked continuity with fewer falls, without proving the cause.",
    sources: ["https://www.nice.org.uk/guidance/qs123/chapter/quality-statement-3-consistent-team-of-home-care-workers", "https://pubmed.ncbi.nlm.nih.gov/38505005/"],
    measuredBy: ["familiar"],
  },
  {
    id: "skill_mix",
    class: "skills",
    name: "Skill mix",
    extends: "competence",
    means: "The right blend of training and experience across everyone on a visit or a team, not only each person alone.",
    choosing: "When two carers work together, make sure one knows the person and the training the role asks for is there.",
    investigating: "Did the carers there have the training the role asks for, and did anyone know the person?",
    limits: "It sees recorded training and visits, not how skilled someone is.",
    evidence: "Mostly from care homes: a 2024 NIHR study looked at numbers, skill mix and stability together. There's little on home care yet.",
    sources: ["https://doaj.org/article/b6625c317d6946d9aedb2c583ac42bd5"],
    measuredBy: [],
  },
  {
    id: "ethnic_barriers",
    class: "understanding",
    name: "Ethnic barriers",
    extends: "rapport",
    means: "Language, culture or prejudice getting between a person and good care, or between a carer and fair treatment.",
    choosing: "Prefer a carer who speaks the language the person asked for. When nobody does, say so and suggest an interpreter or a family contact. Suggest asking the person what matters in their home.",
    investigating: "Could they understand each other? In a complaint, is it about what happened, or about who the carer is? If it's about race, accent or religion, support the carer.",
    limits: "Never record, guess or choose by anyone's ethnicity, race, religion or nationality, or guess a language from a name. Research on matching by ethnicity is mixed; understanding each other is what this is about.",
    evidence: "Reviews of UK care find language and cultural barriers to using services. An NIHR review found the case for matching by ethnicity equivocal at best.",
    sources: ["https://pmc.ncbi.nlm.nih.gov/articles/PMC4283974", "https://njl-admin.nihr.ac.uk/document/download/2036248"],
    measuredBy: [],
  },
  {
    id: "empathy",
    class: "relationship",
    name: "Empathy",
    extends: "rapport",
    means: "People feel cared about, not only cared for.",
    choosing: "Praise for a pairing counts for it; complaints and requests for someone else count against it.",
    investigating: "What have people said about this pairing before, good and bad?",
    limits: "It only knows what people said. Never call someone unkind or rank them; suggest a supportive talk, shadowing or coaching.",
    evidence: "NICE asks that people are treated with empathy, courtesy, respect and in a dignified way.",
    sources: [NICE_HOME],
    measuredBy: ["empathy"],
  },
  {
    id: "reliability",
    class: "time",
    name: "Reliability",
    extends: "readiness",
    means: "Visits happen, and when people expect them.",
    choosing: "Avoid a booking that would make this visit or the next one late.",
    investigating: "Was it late or missed, and has that been happening to this person?",
    limits: "It says when, not why. Someone may have gone and forgotten to check in.",
    evidence: "NICE asks providers to watch missed and late visits closely, above all for people who live alone.",
    sources: [NICE_HOME],
    measuredBy: ["kept", "on_time"],
  },
  {
    id: "time",
    class: "time",
    name: "Enough time",
    extends: "readiness",
    means: "Time to do things properly and be kind while doing it.",
    choosing: "Don't shorten or squeeze a visit to make a plan fit. Question one planned under 30 minutes.",
    investigating: "Did the visit get the time planned, and was that enough?",
    limits: "A visit can end early because the person wanted that, and a short one can be agreed.",
    evidence: "NICE sets 30 minutes as the shortest visit unless a shorter one was agreed.",
    sources: ["https://www.nice.org.uk/guidance/QS123/chapter/quality-statement-4-length-of-home-care-visits"],
    measuredBy: ["full_time", "long_enough"],
  },
  {
    id: "travel",
    class: "time",
    name: "Room to travel",
    extends: "readiness",
    means: "Time to get from one person to the next without cutting anyone short.",
    choosing: "Count the journey from the visit before and to the one after.",
    investigating: "Could the carer have got there in time from the visit before?",
    limits: "A straight line at 20 mph. It doesn't know the traffic, or how someone travels.",
    evidence: "Welsh Government research in 2026 links visits cut short with not enough travel time.",
    sources: ["https://www.gov.wales/sites/default/files/statistics-and-research/2026-01/research-exploring-zero-hours-contracts-and-call-clipping-in-domiciliary-care-995030.pdf"],
    measuredBy: ["travel"],
  },
  {
    id: "choice",
    class: "relationship",
    name: "Choice and control",
    extends: "rapport",
    means: "People have a say in who comes and when.",
    choosing: "Respect a preferred carer gender. If a time has to move, suggest asking the person first.",
    investigating: "Was something they'd asked for not followed?",
    limits: "A wish to avoid a carer for their race or religion isn't a choice to plan around.",
    evidence: "Choice and control is one of the values the government's guidance on AI in social care asks tools to support.",
    sources: ["https://www.gov.uk/government/publications/artificial-intelligence-ai-in-social-care/ai-in-social-care"],
    measuredBy: [],
  },
];
export const DETERMINANT = Object.fromEntries(DETERMINANTS.map((d) => [d.id, d])) as Record<DeterminantId, Determinant>;

/** As Persona is given it, with every question. */
export const libraryPrompt = () =>
  `What shapes the quality of care, beyond the four Layers. Think with these; don't recite them. For any job, weigh the ones that matter to it and say, in plain words, which made the difference and which you couldn't check.
${DETERMINANTS.map((d) => `- ${d.name}: ${d.means} Choosing: ${d.choosing} Looking into a Case: ${d.investigating} Careful: ${d.limits}`).join("\n")}
You may see something else that matters, such as distance from family or a change of routine. Say so as a question for the office, not a finding.`;
