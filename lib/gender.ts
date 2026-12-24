// Preferred carer gender (D64). A person (a Package, or a resident or patient)
// may prefer a female or male carer; a carer's gender is recorded only to
// honour that. It's a preference about who visits, not a care record.

export const CARER_GENDERS = ["Female", "Male", "Non-binary"] as const;
export const PREFERENCES = ["Female", "Male"] as const;

export const cleanGender = (v: unknown): string | null =>
  typeof v === "string" && (CARER_GENDERS as readonly string[]).includes(v)
    ? v
    : null;
export const cleanPreference = (v: unknown): string | null =>
  typeof v === "string" && (PREFERENCES as readonly string[]).includes(v)
    ? v
    : null;

export type GenderFit = "match" | "mismatch" | "unknown" | null;

/** How a carer fits a preference: null when there's no preference. */
export function genderFit(
  preference: string | null | undefined,
  carerGender: string | null | undefined,
): GenderFit {
  if (!preference) return null;
  if (!carerGender) return "unknown";
  return carerGender === preference ? "match" : "mismatch";
}

export const preferenceWords = (preference: string) =>
  `prefers a ${preference.toLowerCase()} carer`;
