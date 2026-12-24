import { timingSafeEqual } from "node:crypto";

/**
 * New organisations need an invite code during the pilot (SIGNUP_CODE).
 * Without one set, sign-up is open in development and closed in production.
 */
export function signupMode(): "open" | "code" | "closed" {
  if (process.env.SIGNUP_CODE) return "code";
  return process.env.NODE_ENV === "production" ? "closed" : "open";
}

export function codeMatches(input: string): boolean {
  const code = process.env.SIGNUP_CODE;
  if (!code) return signupMode() === "open";
  const a = Buffer.from(input.trim());
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Job roles every new organisation starts with, so Competence has something to check. */
export const STARTER_ROLES = [
  {
    name: "Care assistant",
    requiredTraining: ["Care Certificate", "Moving and handling"],
  },
  {
    name: "Senior carer",
    requiredTraining: [
      "Care Certificate",
      "Moving and handling",
      "Medication awareness",
    ],
  },
];
