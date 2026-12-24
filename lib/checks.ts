export type ExpiryState = "EXPIRED" | "DUE_SOON" | "OK" | "MISSING";

export const DUE_SOON_DAYS = 60;

export function daysUntil(date: Date, now: Date = new Date()): number {
  const start = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.ceil((start(date) - start(now)) / 86_400_000);
}

interface CheckLike {
  kind: string;
  name: string;
  expiresAt: Date | null;
}

/**
 * The check that counts for a kind (and, for training, a course name): the one
 * lasting longest. A renewal adds a new record; the old expired one must not
 * win. A check with no expiry date outlasts any dated one.
 */
export function bestCheck<T extends CheckLike>(
  checks: T[],
  kind: string,
  name?: string,
): T | undefined {
  let best: T | undefined;
  for (const k of checks) {
    if (k.kind !== kind || (name !== undefined && k.name !== name)) continue;
    if (!best) best = k;
    else if (best.expiresAt && (!k.expiresAt || k.expiresAt > best.expiresAt))
      best = k;
  }
  return best;
}

/** A check with no expiry date is OK once it exists. */
export function expiryState(
  check: { expiresAt: Date | null } | null | undefined,
  now: Date = new Date(),
): ExpiryState {
  if (!check) return "MISSING";
  if (!check.expiresAt) return "OK";
  const days = daysUntil(check.expiresAt, now);
  if (days < 0) return "EXPIRED";
  if (days <= DUE_SOON_DAYS) return "DUE_SOON";
  return "OK";
}

/** The statutory checks every carer needs before working. */
export const STATUTORY = [
  { kind: "DBS", label: "Enhanced DBS" },
  { kind: "RIGHT_TO_WORK", label: "Right to work" },
] as const;

export const STATE_TONE = {
  OK: "ok",
  DUE_SOON: "warn",
  EXPIRED: "bad",
  MISSING: "bad",
} as const;
export const STATE_LABEL = {
  OK: "OK",
  DUE_SOON: "DUE SOON",
  EXPIRED: "EXPIRED",
  MISSING: "MISSING",
} as const;

export interface ComplianceRow {
  carerId: string;
  carer: string;
  carerStatus: string;
  item: string;
  kind: string;
  /** The course name for training; the label otherwise. Used to record a renewal. */
  name: string;
  state: ExpiryState;
  expiresAt: Date | null;
  daysLeft: number | null;
  nextShift: Date | null;
  /** A statutory check missing or expired on someone who can be booked: bookings are refused. */
  blocksBooking: boolean;
}

const URGENCY: Record<ExpiryState, number> = {
  EXPIRED: 0,
  MISSING: 1,
  DUE_SOON: 2,
  OK: 3,
};

/**
 * Every check that matters, one row each, most urgent first: DBS and right to
 * work for everyone, the training their role requires (matched by job title),
 * and any other dated training on file.
 */
export function complianceRows(
  carers: {
    id: string;
    firstName: string;
    lastName: string;
    status: string;
    jobTitle: string | null;
    checks: (CheckLike & { id: string })[];
  }[],
  roles: { name: string; requiredTraining: string[] }[],
  nextShift: Map<string, Date>,
  now: Date = new Date(),
): ComplianceRow[] {
  const rows: ComplianceRow[] = [];
  for (const c of carers) {
    if (c.status === "INACTIVE") continue;
    const base = {
      carerId: c.id,
      carer: `${c.firstName} ${c.lastName}`.trim(),
      carerStatus: c.status,
      nextShift: nextShift.get(c.id) ?? null,
    };
    const push = (
      item: string,
      kind: string,
      name: string,
      statutory: boolean,
    ) => {
      const check = bestCheck(
        c.checks,
        kind,
        kind === "TRAINING" ? name : undefined,
      );
      const state = expiryState(check, now);
      rows.push({
        ...base,
        item,
        kind,
        name,
        state,
        expiresAt: check?.expiresAt ?? null,
        daysLeft: check?.expiresAt ? daysUntil(check.expiresAt, now) : null,
        blocksBooking:
          statutory &&
          c.status === "ACTIVE" &&
          (state === "EXPIRED" || state === "MISSING"),
      });
    };
    for (const s of STATUTORY) push(s.label, s.kind, s.label, true);
    const required =
      roles.find(
        (r) => c.jobTitle && r.name.toLowerCase() === c.jobTitle.toLowerCase(),
      )?.requiredTraining ?? [];
    const onFile = c.checks
      .filter((k) => k.kind === "TRAINING" && k.expiresAt)
      .map((k) => k.name);
    for (const t of [...new Set([...required, ...onFile])])
      push(t, "TRAINING", t, false);
  }
  const far = Number.MAX_SAFE_INTEGER;
  return rows.sort(
    (a, b) =>
      URGENCY[a.state] - URGENCY[b.state] ||
      Number(b.blocksBooking) - Number(a.blocksBooking) ||
      (a.daysLeft ?? far) - (b.daysLeft ?? far) ||
      (a.nextShift?.getTime() ?? far) - (b.nextShift?.getTime() ?? far) ||
      a.carer.localeCompare(b.carer),
  );
}
