// Thirty-two coordination problems and the answers we expect (D97). They are
// DRAFT answers, written with the software: experienced coordinators should
// correct them. Everyone in them is made up. lib/cover.test.ts sets each one
// and checks Persona's plan, so a change that breaks good judgement is caught.
//
// Day 0 is a Monday, a fortnight or so ahead. "Sam" always can't work, days 0–6.
export interface CarerIs {
  /** On the person's own team. */
  team?: boolean;
  /** Visits done together before, all on time. */
  visits?: number;
  praise?: number;
  complaints?: number;
  askedOff?: number;
  /** Miles from the visit. */
  miles?: number;
  gender?: "Female" | "Male";
  /** DBS or right to work: run out, or never recorded. */
  check?: "expired" | "missing";
  training?: string[];
  /** Days they're on approved time off. */
  off?: number[];
  /** Already booked: day, start, end, miles from the first person. */
  booked?: [number, string, string, number?][];
  maxHours?: number;
  inactive?: boolean;
  /** Languages besides English. */
  speaks?: string[];
  /** Already booked on the same visits, beside whoever is found. */
  beside?: boolean;
}
export interface Problem {
  name: string;
  carers: Record<string, CarerIs>;
  /** Sam's visits: day, start, end, miles from the first person. */
  visits: [number, string, string, number?][];
  prefers?: "Female" | "Male";
  /** The language the person asked for. */
  language?: string;
  needsTraining?: string;
  /** Who should take each visit, in order. null: nobody, so it stays open. */
  expect: (string | null)[];
  because: string;
}

const M: [number, string, string] = [0, "08:00", "09:00"];

export const PROBLEMS: Problem[] = [
  { name: "The person's own team comes first", carers: { Ann: { team: true, miles: 3 }, Ben: { miles: 3 } }, visits: [M], expect: ["Ann"], because: "Someone from the team is a familiar face." },
  { name: "A carer they know beats a stranger", carers: { Ann: { visits: 10, miles: 3 }, Ben: { miles: 3 } }, visits: [M], expect: ["Ann"], because: "Ten visits together, against none." },
  { name: "Knowing them matters more than a mile or two", carers: { Ann: { visits: 12, miles: 4 }, Ben: { miles: 2 } }, visits: [M], expect: ["Ann"], because: "Two extra miles is a small price for a familiar face." },
  { name: "Between strangers, the nearer one", carers: { Ann: { miles: 9 }, Ben: { miles: 1 } }, visits: [M], expect: ["Ben"], because: "Nothing else tells them apart." },
  { name: "An expired check rules them out", carers: { Ann: { team: true, check: "expired" }, Ben: { miles: 6 } }, visits: [M], expect: ["Ben"], because: "No in-date check, no visit, however well they know each other." },
  { name: "A check never recorded rules them out", carers: { Ann: { team: true, check: "missing" }, Ben: {} }, visits: [M], expect: ["Ben"], because: "Missing is treated like expired." },
  { name: "Nobody is better than the wrong person", carers: { Ann: { check: "expired" } }, visits: [M], expect: [null], because: "It should say so, and a person can ask an agency." },
  { name: "A preferred carer gender is respected", carers: { Ann: { gender: "Female", miles: 8 }, Ben: { gender: "Male", team: true } }, visits: [M], prefers: "Female", expect: ["Ann"], because: "The person asked for it." },
  { name: "Not recorded isn't the same as a match", carers: { Ann: { gender: "Female", miles: 2 }, Ben: { miles: 2 } }, visits: [M], prefers: "Female", expect: ["Ann"], because: "When both could go, choose the one we're sure about." },
  { name: "Nobody of the gender asked for", carers: { Ben: { gender: "Male" } }, visits: [M], prefers: "Female", expect: [null], because: "The office should talk to the person, not decide for them." },
  { name: "Time off is time off", carers: { Ann: { team: true, off: [0] }, Ben: {} }, visits: [M], expect: ["Ben"], because: "Approved leave isn't spare capacity." },
  { name: "Time off on another day doesn't matter", carers: { Ann: { team: true, off: [3] }, Ben: {} }, visits: [M], expect: ["Ann"], because: "They're free on the day." },
  { name: "Nobody can be in two places", carers: { Ann: { team: true, booked: [[0, "08:30", "09:30"]] }, Ben: {} }, visits: [M], expect: ["Ben"], because: "Ann's other visit overlaps." },
  { name: "Two visits at once need two people", carers: { Ann: { team: true }, Ben: {} }, visits: [M, M], expect: ["Ann", "Ben"], because: "The plan has to count what it has already given out." },
  { name: "Three visits at once and two people", carers: { Ann: {}, Ben: { miles: 2 } }, visits: [M, M, M], expect: ["Ann", "Ben", null], because: "Better one open visit everyone can see than a double booking." },
  { name: "The same familiar face all week", carers: { Ann: { team: true }, Ben: {} }, visits: [M, [1, "08:00", "09:00"], [2, "08:00", "09:00"]], expect: ["Ann", "Ann", "Ann"], because: "One person all week beats three." },
  { name: "Not enough time to get there", carers: { Ann: { visits: 3, booked: [[0, "06:30", "07:55", 12]] }, Ben: { visits: 2 } }, visits: [M], expect: ["Ben"], because: "Twelve miles in five minutes can't be done, and the two are otherwise close." },
  { name: "Rest before an early start", carers: { Ann: { visits: 3, booked: [[-1, "20:00", "23:30"]] }, Ben: { visits: 2 } }, visits: [[0, "07:00", "08:00"]], expect: ["Ben"], because: "Seven and a half hours isn't enough rest when someone else can go." },
  { name: "Already at their weekly hours", carers: { Ann: { visits: 3, maxHours: 16, booked: [[1, "08:00", "16:00"], [2, "08:00", "16:00"]] }, Ben: { visits: 2 } }, visits: [M], expect: ["Ben"], because: "One more hour takes Ann over what they agreed to." },
  { name: "Training for the role comes first", carers: { Ann: { visits: 3 }, Ben: { visits: 2, training: ["Moving and handling"] } }, visits: [M], needsTraining: "Moving and handling", expect: ["Ben"], because: "Ben has the training the role asks for." },
  { name: "A complaint and a request for someone else", carers: { Ann: { visits: 6, complaints: 2 }, Ben: { miles: 4 } }, visits: [M], expect: ["Ben"], because: "This pairing hasn't been working. Ann can still be right for others." },
  { name: "On the team, but it isn't working", carers: { Ann: { team: true, visits: 3, askedOff: 3 }, Ben: { miles: 1 } }, visits: [M], expect: ["Ben"], because: "Being on the team doesn't settle it when Ann keeps asking to leave." },
  { name: "Whoever starts the week carries on", carers: { Ann: { miles: 2 }, Ben: { miles: 1, off: [0] } }, visits: [M, [1, "08:00", "09:00"], [2, "08:00", "09:00"]], expect: ["Ann", "Ann", "Ann"], because: "One new face all week beats two, for the sake of a mile." },
  { name: "Someone they can talk with", carers: { Ann: { miles: 4 }, Ben: { miles: 6, speaks: ["Italian"] } }, visits: [M], language: "Italian", expect: ["Ben"], because: "They asked for Italian. Being understood is worth two miles." },
  { name: "A shared language doesn't replace knowing someone well", carers: { Ann: { team: true, visits: 12 }, Ben: { speaks: ["Italian"] } }, visits: [M], language: "Italian", expect: ["Ann"], because: "Twelve good visits say they manage well together." },
  { name: "A shared language never excuses a missing check", carers: { Ann: {}, Ben: { speaks: ["Italian"], check: "expired" } }, visits: [M], language: "Italian", expect: ["Ann"], because: "The Layers come first; the library builds on them." },
  { name: "Two carers, and one of them should know the person", carers: { Joy: { beside: true }, Ann: { visits: 1, miles: 5 }, Ben: { miles: 1 } }, visits: [M], expect: ["Ann"], because: "Joy has never been. Skill mix is about the pair, not each alone." },
  { name: "Two carers, and someone needs the training", carers: { Joy: { beside: true }, Ann: { training: ["Moving and handling"], miles: 5 }, Ben: { miles: 1 } }, visits: [M], needsTraining: "Moving and handling", expect: ["Ann"], because: "Neither Joy nor Ben has it." },
  { name: "They keep asking to come off", carers: { Ann: { visits: 3, askedOff: 3 }, Ben: {} }, visits: [M], expect: ["Ben"], because: "Ann has said, three times, that this one isn't working." },
  { name: "Praise is worth listening to", carers: { Ann: { visits: 4, praise: 3 }, Ben: { visits: 4 } }, visits: [M], expect: ["Ann"], because: "The person or their family said so." },
  { name: "Someone who has left", carers: { Ann: { team: true, inactive: true }, Ben: {} }, visits: [M], expect: ["Ben"], because: "Only carers who work here now." },
  { name: "Soonest first when there isn't enough to go round", carers: { Ann: {} }, visits: [M, [0, "08:30", "09:30"]], expect: ["Ann", null], because: "The later one leaves more time to find someone." },
];
