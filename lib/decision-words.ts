// The decision log's words, safe to use in the browser (D91).

/** Why someone other than the first suggestion was chosen. Fixed, so no care detail can be typed in. */
export const REASONS = {
  KNOWS_THEM: "They know each other well",
  ASKED_FOR: "They were asked for",
  FIRST_COULDNT: "The first choice couldn't do it",
  SHARE_HOURS: "Sharing hours out",
  TRAVEL: "Easier to get there",
  EXPERIENCE: "Better experience for it",
  LANGUAGE: "They share a language",
  OTHER: "Something else",
} as const;
export type Reason = keyof typeof REASONS;
export const REASON_KEYS = Object.keys(REASONS) as [Reason, ...Reason[]];

export const VIA: Record<string, string> = {
  form: "on screen",
  assist: "through Assist",
  text: "by text",
  request: "from the carer's request",
};

/** Asked after booking someone who wasn't the first suggestion. */
export interface AskWhy {
  id: string;
  chosen: string;
  first: string;
}
