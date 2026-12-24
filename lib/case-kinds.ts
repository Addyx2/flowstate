import type {
  IncidentCategory,
  IncidentSeverity,
  IncidentStage,
} from "@prisma/client";

/** The kinds of Case and their starting steps (D72). No imports, so the seed can use it. */
export const CATEGORY: Record<
  IncidentCategory,
  { label: string; hint: string }
> = {
  ATTENDANCE: { label: "Attendance", hint: "A missed, late or short visit" },
  MEDICATION: {
    label: "Medication",
    hint: "A medication incident. Record the details in your care-records system, not here",
  },
  SAFEGUARDING: {
    label: "Safeguarding",
    hint: "A concern that someone may be at risk of harm",
  },
  ACCIDENT: {
    label: "Accident or near miss",
    hint: "Something happened, or nearly did, on a visit",
  },
  COMPLAINT: {
    label: "Complaint",
    hint: "From a person, a family or a commissioner",
  },
  CONDUCT: {
    label: "Staff conduct",
    hint: "How a carer or staff member acted",
  },
  ACCESS: {
    label: "Access or property",
    hint: "Key safe, keys, the home or belongings",
  },
  OTHER: { label: "Other", hint: "Anything else to follow through" },
};

export const SEVERITY: Record<IncidentSeverity, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
};

export const STAGES: IncidentStage[] = [
  "REPORTED",
  "INVESTIGATING",
  "ACTION",
  "RESOLVED",
];
export const STAGE: Record<IncidentStage, { label: string; next?: string }> = {
  REPORTED: { label: "Reported", next: "Start looking into it" },
  INVESTIGATING: { label: "Investigating", next: "Move to action" },
  ACTION: { label: "Action", next: "Resolve" },
  RESOLVED: { label: "Resolved" },
};

const RECORD =
  "Record the details in your care-records system and note its reference here";
const SAFE =
  "Check the person is safe now (ring 999, or NHS 111 for urgent advice, if needed)";

/** The starting steps for each kind of Case. Prompts, not a regulation: the provider decides. */
export const STEPS: Record<IncidentCategory, string[]> = {
  ATTENDANCE: [
    SAFE,
    "Contact the carer to find out what happened",
    "Cover the visit or rearrange it",
    "Tell the person or their family, as agreed",
    "Decide on follow-up with the carer",
  ],
  MEDICATION: [
    SAFE,
    RECORD,
    "Tell the person's family or representative, as agreed",
    "Speak with the carer about what happened",
    "Decide on follow-up: supervision, a spot check or training",
    "Your registered manager decides whether a referral or notification is needed",
  ],
  SAFEGUARDING: [
    SAFE,
    RECORD,
    "Tell your safeguarding lead",
    "Your safeguarding lead decides on a referral to the local authority",
    "Agree any changes to who visits",
  ],
  ACCIDENT: [
    SAFE,
    RECORD,
    "Find out what happened and who was there",
    "Make the visit or the home safer if needed",
    "Your registered manager decides whether a notification is needed",
  ],
  COMPLAINT: [
    "Acknowledge the complaint",
    "Find out what happened",
    "Agree what will change",
    "Reply to the person who complained",
    "Note any learning",
  ],
  CONDUCT: [
    "Find out what happened and who was there",
    "Speak with the staff member",
    "Decide on follow-up: supervision, training or HR",
    "Agree any changes to who visits",
  ],
  ACCESS: [
    "Make the home secure",
    "Change the key safe code or replace keys if needed",
    "Tell the person or their family",
    "Update access instructions on the Package",
  ],
  OTHER: ["Find out what happened", "Agree what to do", "Follow up"],
};

export const caseRef = (n: number) => `C-${String(n).padStart(4, "0")}`;
