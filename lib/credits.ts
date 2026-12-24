import { randomUUID } from "node:crypto";

import { productApiJson } from "./aultrum-id";
import { prisma } from "./db";
import { allow } from "./rate-limit";

// Credits and usage limits (D65). Everything that costs Aultrum money (a
// Pushbot text, an Assist answer) spends from the organisation's Allowance in
// Aultrum ID, the same prepaid credits Pleasant's Pushbots and Gateway use
// (1 credit = 1p; prices live in Aultrum ID, never here). Flowstate asks
// before each action: when the Allowance says no, the action doesn't happen.
// If Aultrum ID can't be reached, Flowstate carries on rather than leave a
// shift unfilled, and the miss is logged. Daily usage limits sit on top, so a
// runaway routine or a loop can't spend an organisation's credits in a day.

export type CreditAction = "sms_out" | "sms_in" | "assist_turn";
export type Charge =
  | { ok: true; enforced: boolean }
  | { ok: false; reason: "empty" | "no_plan" | "limit"; message: string };

/** Texts over 160 characters go as several parts, each charged. */
export const textParts = (body: string) =>
  body.length <= 160 ? 1 : Math.ceil(body.length / 153);

const DAY = 24 * 60 * 60;
const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

/** Daily usage limits. Override per deployment with the FLOWSTATE_LIMIT_* settings. */
export const LIMITS = {
  get assistPerPerson() {
    return envInt("FLOWSTATE_LIMIT_ASSIST_PER_PERSON", 100);
  },
  get assistPerOrganisation() {
    return envInt("FLOWSTATE_LIMIT_ASSIST_PER_ORG", 500);
  },
  get textsPerOrganisation() {
    return envInt("FLOWSTATE_LIMIT_TEXTS_PER_ORG", 400);
  },
};

export const LIMIT_MESSAGES = {
  assistPerson:
    "You've reached today's limit for Assist. It resets at midnight.",
  assistOrganisation:
    "Your organisation has reached today's limit for Assist. It resets at midnight.",
  texts:
    "Your organisation has reached today's limit for Pushbot texts. It resets at midnight.",
};

export class CreditsRefused extends Error {
  constructor(
    public readonly reason: "empty" | "no_plan" | "limit",
    message: string,
  ) {
    super(message);
    this.name = "CreditsRefused";
  }
}

const usageKey = (kind: "assist" | "texts", who: "org" | "user", id: string) =>
  `usage:${kind}:${who}:${id}`;

async function record(
  agencyId: string,
  action: CreditAction,
  quantity: number,
  outcome: string,
  userId?: string | null,
) {
  await prisma.creditUse
    .create({
      data: { agencyId, action, quantity, outcome, userId: userId ?? null },
    })
    .catch((e) => console.error("credit use not recorded", e));
}

async function agencyName(agencyId: string) {
  return (
    (
      await prisma.agency.findUnique({
        where: { id: agencyId },
        select: { name: true },
      })
    )?.name ?? "Organisation"
  );
}

/** Asks the Allowance to charge one metered action before it happens. */
export async function spendCredits(
  agencyId: string,
  action: CreditAction,
  quantity = 1,
  key: string = randomUUID(),
  userId?: string | null,
): Promise<Charge> {
  const res = await productApiJson<{
    ok?: boolean;
    enforced?: boolean;
    reason?: "empty" | "no_plan";
    message?: string;
    error?: string;
  }>("POST", "/allowance/spend", {
    orgId: agencyId,
    orgName: await agencyName(agencyId),
    action,
    quantity,
    key: `${agencyId}:${key}`,
  });
  if (res?.status === 402 && res.json.reason) {
    console.log(
      JSON.stringify({
        event: "credits_refused",
        agencyId,
        action,
        reason: res.json.reason,
      }),
    );
    await record(agencyId, action, quantity, "REFUSED", userId);
    return {
      ok: false,
      reason: res.json.reason,
      message: res.json.message ?? "Your organisation's credits have run out.",
    };
  }
  if (!res || res.status !== 200) {
    console.error(
      JSON.stringify({
        event: "credits_unreachable",
        agencyId,
        action,
        status: res?.status ?? null,
        error: res?.json.error ?? null,
      }),
    );
    await record(agencyId, action, quantity, "UNREACHABLE", userId);
    return { ok: true, enforced: false };
  }
  await record(
    agencyId,
    action,
    quantity,
    res.json.enforced ? "CHARGED" : "NOT_ENFORCED",
    userId,
  );
  return { ok: true, enforced: !!res.json.enforced };
}

/** Before an Assist answer: today's limits, then one credit charge. Throws CreditsRefused. */
export async function chargeAssist(
  agencyId: string,
  userId: string,
): Promise<void> {
  if (
    !(await allow(
      usageKey("assist", "user", userId),
      LIMITS.assistPerPerson,
      DAY,
    ))
  ) {
    await record(agencyId, "assist_turn", 1, "LIMITED", userId);
    throw new CreditsRefused("limit", LIMIT_MESSAGES.assistPerson);
  }
  if (
    !(await allow(
      usageKey("assist", "org", agencyId),
      LIMITS.assistPerOrganisation,
      DAY,
    ))
  ) {
    await record(agencyId, "assist_turn", 1, "LIMITED", userId);
    throw new CreditsRefused("limit", LIMIT_MESSAGES.assistOrganisation);
  }
  const charge = await spendCredits(
    agencyId,
    "assist_turn",
    1,
    randomUUID(),
    userId,
  );
  if (!charge.ok) throw new CreditsRefused(charge.reason, charge.message);
}

/** Before a Pushbot text goes out: today's limit, then its parts. */
export async function chargeText(
  agencyId: string,
  body: string,
  key?: string,
): Promise<Charge> {
  const parts = textParts(body);
  if (
    !(await allow(
      usageKey("texts", "org", agencyId),
      LIMITS.textsPerOrganisation,
      DAY,
    ))
  ) {
    await record(agencyId, "sms_out", parts, "LIMITED");
    return { ok: false, reason: "limit", message: LIMIT_MESSAGES.texts };
  }
  return spendCredits(agencyId, "sms_out", parts, key);
}

export interface AllowanceView {
  enforced: boolean;
  balance: number;
  plan: string | null;
  planStatus: string | null;
  covered: boolean;
  autoTopUp: boolean;
  manageUrl: string;
  prices: { action: string; credits: number; label: string; unit: string }[];
  plans: {
    key: string;
    name: string;
    pence: number;
    credits: number;
    line: string;
    /** Active carers the plan covers; none for a plan agreed by hand. */
    carers?: number;
    /** Agreed with Aultrum rather than bought here. */
    contact?: boolean;
  }[];
  packs?: { key: string; credits: number; pence: number }[];
  /** A month's price for each active carer beyond the plan. */
  extraCarerPence?: number;
  contactUrl?: string;
}

/** The organisation's Allowance as Aultrum ID sees it. Null when it can't be reached. */
export async function allowanceView(
  agencyId: string,
): Promise<AllowanceView | null> {
  const q = new URLSearchParams({
    orgId: agencyId,
    orgName: await agencyName(agencyId),
  });
  const res = await productApiJson<AllowanceView>("GET", `/allowance?${q}`);
  return res?.status === 200 ? res.json : null;
}

/** Whether a Pushbot can start texting: false only when the Allowance is enforced and can't pay. */
export async function canSpend(
  agencyId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const view = await allowanceView(agencyId);
  if (!view || !view.enforced) return { ok: true };
  if (!view.covered)
    return {
      ok: false,
      message:
        "Pushbot texts need a plan. An admin can choose one in Aultrum Workspace under Allowance.",
    };
  if (view.balance <= 0 && !view.autoTopUp)
    return {
      ok: false,
      message:
        "Your organisation's credits have run out. An admin can top up in Aultrum Workspace under Allowance.",
    };
  return { ok: true };
}

/** How much of today's limits has been used, for the Credits page. */
export async function usageToday(
  agencyId: string,
  userId: string,
  now = new Date(),
) {
  const windowStart = new Date(
    Math.floor(now.getTime() / (DAY * 1000)) * DAY * 1000,
  );
  const rows = await prisma.rateLimit.findMany({
    where: {
      key: {
        in: [
          usageKey("assist", "user", userId),
          usageKey("assist", "org", agencyId),
          usageKey("texts", "org", agencyId),
        ],
      },
    },
  });
  const count = (key: string) => {
    const row = rows.find((r) => r.key === key);
    return row && row.windowStart.getTime() === windowStart.getTime()
      ? row.count
      : 0;
  };
  return {
    assistMine: {
      used: count(usageKey("assist", "user", userId)),
      limit: LIMITS.assistPerPerson,
    },
    assistOrganisation: {
      used: count(usageKey("assist", "org", agencyId)),
      limit: LIMITS.assistPerOrganisation,
    },
    texts: {
      used: count(usageKey("texts", "org", agencyId)),
      limit: LIMITS.textsPerOrganisation,
    },
  };
}

/** This month's metered use, grouped by action and outcome. */
export async function usageThisMonth(agencyId: string, now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const rows = await prisma.creditUse.groupBy({
    by: ["action", "outcome"],
    where: { agencyId, createdAt: { gte: from } },
    _sum: { quantity: true },
    _count: true,
  });
  return rows.map((r) => ({
    action: r.action,
    outcome: r.outcome,
    quantity: r._sum.quantity ?? 0,
    times: r._count,
  }));
}
