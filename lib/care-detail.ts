// Texts carry shift details only, never care details (docs/scope.md, D81).
// Plain words anyone can check, not a judgement: it catches the obvious ones
// before they're sent or kept.
const CARE =
  /\b(medications?|medicines?|meds|tablets?|pills?|insulin|morphine|warfarin|antibiotics?|inhalers?|injections?|doses?|dosage|\d+ ?mg|catheters?|stomas?|peg feed|pressure sores?|wounds?|dressings?|dementia|alzheimer'?s?|parkinson'?s?|diabet\w+|epilep\w+|seizures?|incontinen\w+|continence|diagnos\w+|prescri\w+|care plan|dnacpr|dnr|suicid\w+|self.harm\w*)\b/i;

/** The first word that looks like a care detail, or null. */
export const careDetail = (text: string): string | null =>
  CARE.exec(text)?.[0] ?? null;
