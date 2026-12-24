// Sidebar preferences live in cookies so the server draws the right sidebar
// on first paint (no flash of the wide one). Shared by the server layout and
// the client sidebar, so this file must stay free of "use client".
//
// The icon-only sidebar is the default (D55): the wide one shows only once
// someone expands it, and that choice is remembered.
export const WIDE_COOKIE = "flowstate_nav_wide";
// In the wide sidebar, categories show folded (icon and name) until opened;
// the one holding the current page opens itself. Someone's own choices are
// kept as "Title:1" (opened) or "Title:0" (folded).
export const SECTIONS_COOKIE = "flowstate_nav_sections";

export const startsWide = (value: string | undefined) => value === "1";
export type SectionChoices = Record<string, boolean>;

export function sectionChoices(value: string | undefined): SectionChoices {
  const out: SectionChoices = {};
  if (!value) return out;
  for (const part of decodeURIComponent(value).split(",")) {
    const i = part.lastIndexOf(":");
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1) === "1";
  }
  return out;
}

export const sectionChoicesCookie = (choices: SectionChoices) =>
  Object.entries(choices)
    .map(([title, open]) => `${title}:${open ? 1 : 0}`)
    .join(",");

/** Whether a category shows its pages: the person's choice, else open only if it holds the current page. */
export const sectionOpen = (
  choices: SectionChoices,
  title: string,
  holdsActive: boolean,
) => choices[title] ?? holdsActive;
