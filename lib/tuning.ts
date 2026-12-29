// How much suggestions weigh travel, rapport and shared hours (D95). Everyone
// starts at "normal"; an admin can agree to more after Persona shows why.
export const TUNABLE = {
  travel: "a short journey",
  rapport: "knowing each other",
  hours: "sharing hours out",
} as const;
export type Tunable = keyof typeof TUNABLE;
export const TUNABLES = Object.keys(TUNABLE) as [Tunable, ...Tunable[]];
export const AMOUNTS = ["normal", "more", "much more"] as const;
export type Amount = (typeof AMOUNTS)[number];

export type Tuning = Record<Tunable, { amount: Amount; since?: string }>;

export function readTuning(json: unknown): Tuning {
  const from = (json && typeof json === "object" ? json : {}) as Record<string, { amount?: unknown; since?: unknown } | undefined>;
  return Object.fromEntries(
    TUNABLES.map((k) => [
      k,
      {
        amount: AMOUNTS.find((a) => a === from[k]?.amount) ?? "normal",
        since: typeof from[k]?.since === "string" ? from[k].since : undefined,
      },
    ]),
  ) as Tuning;
}

/** Points per mile, points for each step of Rapport above low, and points per hour already worked that week. */
export function weights(t: Tuning) {
  const step = (k: Tunable) => AMOUNTS.indexOf(t[k].amount);
  return { mile: 1.5 * 1.5 ** step("travel"), rapport: (2 / 3) * 1.5 ** step("rapport"), hour: 0.5 * step("hours") };
}
