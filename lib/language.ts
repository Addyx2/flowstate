// A language is something a person prefers and a carer can speak (D98). It's a
// skill and a way to be understood. Ethnicity is never recorded or guessed.
export const LANGUAGES = ["Arabic", "Bengali", "British Sign Language", "Cantonese", "French", "Gujarati", "Hindi", "Igbo", "Italian", "Malayalam", "Mandarin", "Nepali", "Polish", "Portuguese", "Punjabi", "Romanian", "Shona", "Somali", "Spanish", "Tagalog", "Tamil", "Turkish", "Urdu", "Welsh", "Yoruba"];

const tidy = (s: string) => {
  const t = s.replace(/[^\p{L}\p{M} '()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30);
  return t && t[0]!.toUpperCase() + t.slice(1);
};
export const cleanLanguage = (v: unknown): string | null => (typeof v === "string" && tidy(v)) || null;
/** From "Urdu, punjabi": up to eight, no repeats. */
export const cleanLanguages = (v: unknown): string[] =>
  typeof v !== "string" ? [] : v.split(/[,;\n]/).map(tidy).filter((l, i, all) => l && all.findIndex((x) => x.toLowerCase() === l.toLowerCase()) === i).slice(0, 8);

/** A language worth planning around. English is what everyone here works in. */
export const wanted = (language: string | null | undefined) => (language && language.trim().toLowerCase() !== "english" ? language.trim() : null);
export const speaks = (languages: string[], language: string) => languages.some((l) => l.toLowerCase() === language.toLowerCase());
