import { randomUUID } from "node:crypto";

import { productApiJson } from "./aultrum-id";
import { prisma } from "./db";
import { demoHome } from "./demo/is";
import { allow } from "./rate-limit";

// Credits and usage limits (D65). Everything that costs Aultrum money (a
// Pushbot text, an Assist answer) spends from the organisation's Allowance in
// Aultrum ID, the same prepaid credits Pleasant's Pushbots and Gateway use
// (1 credit = 1p; prices live in Aultrum ID, never here).
//
// The spend guard (D80, after Tenurage's lib/plans): anything that costs money
// calls spent() first, which says why it can't go ahead or gives null, and
// spend() after, once it has really happened. So a failed text or an answer
// that never came costs nothing. If Aultrum ID can't be reached, Flowstate
// carries on rather than leave a shift unfilled, and the miss is logged. Daily
// usage limits sit on top, so a runaway routine or a loop can't spend an
// organisation's credits in a day.

export type CreditAction = "sms_out" | "sms_in" | "assist_turn" | "number_month";
/** Why something that costs money can't go ahead, in words for the person. */
export interface Refusal {
  reason: "empty" | "no_plan" | "limit";
  message: string;
}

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

/** The daily counts one action goes on, each with its limit. */
function limitsOn(
  agencyId: string,
  action: CreditAction,
  userId?: string | null,
): { key: string; limit: number; message: string }[] {
  if (action === "assist_turn")
    return [
      ...(userId
        ? [
            {
              key: usageKey("assist", "user", userId),
              limit: LIMITS.assistPerPerson,
              message: LIMIT_MESSAGES.assistPerson,
            },
          ]
        : []),
      {
        key: usageKey("assist", "org", agencyId),
        limit: LIMITS.assistPerOrganisation,
        message: LIMIT_MESSAGES.assistOrganisation,
      },
    ];
  if (action === "sms_out")
    return [
      {
        key: usageKey("texts", "org", agencyId),
        limit: LIMITS.textsPerOrganisation,
        message: LIMIT_MESSAGES.texts,
      },
    ];
  return [];
}

/**
 * Before anything that costs money: why it can't go ahead, or null when it
 * can. Reads today's limits and the Allowance and takes nothing.
 */
export async function spent(
  agencyId: string,
  action: CreditAction,
  quantity = 1,
  userId?: string | null,
): Promise<Refusal | null> {
  // A demo's AI comes out of its owner's own organisation; nothing else in it is real (D84).
  const home = await demoHome(agencyId);
  if (home && action !== "assist_turn") return null;
  agencyId = home ?? agencyId;
  const limits = limitsOn(agencyId, action, userId);
  const used = await usedToday(limits.map((l) => l.key));
  const over = limits.find((l) => used(l.key) >= l.limit);
  if (over) {
    await record(agencyId, action, quantity, "LIMITED", userId);
    return { reason: "limit", message: over.message };
  }
  const view = await allowanceView(agencyId);
  if (!view?.enforced) return null;
  const each = view.prices?.find((p) => p.action === action)?.credits ?? 0;
  const refusal: Refusal | null = !view.covered
    ? {
        reason: "no_plan",
        message:
          "This needs a plan. An admin can choose one under Account → Plan and credits.",
      }
    : !view.autoTopUp &&
        (view.balance <= 0 || view.balance < each * quantity)
      ? {
          reason: "empty",
          message:
            "Your organisation's credits have run out. An admin can top up under Account → Plan and credits.",
        }
      : null;
  if (refusal) {
    console.log(
      JSON.stringify({
        event: "credits_refused",
        agencyId,
        action,
        reason: refusal.reason,
      }),
    );
    await record(agencyId, action, quantity, "REFUSED", userId);
  }
  return refusal;
}

/**
 * After it has happened: counts it towards today's limits and charges the
 * Allowance. The same key is only ever charged once. Never throws, and never
 * undoes what was done.
 */
export async function spend(
  agencyId: string,
  action: CreditAction,
  quantity = 1,
  key: string = randomUUID(),
  userId?: string | null,
): Promise<void> {
  try {
    const home = await demoHome(agencyId);
    if (home && action !== "assist_turn") return;
    agencyId = home ?? agencyId;
    for (const l of limitsOn(agencyId, action, userId))
      await allow(l.key, l.limit, DAY);
    const res = await productApiJson<{
      enforced?: boolean;
      reason?: string;
      error?: string;
    }>("POST", "/allowance/spend", {
      orgId: agencyId,
      orgName: await agencyName(agencyId),
      action,
      quantity,
      key: `${agencyId}:${key}`,
    });
    // Two things at once can use the last credits between them: it's done, so it's written down as unpaid.
    const outcome =
      res?.status === 200
        ? res.json.enforced
          ? "CHARGED"
          : "NOT_ENFORCED"
        : res?.status === 402
          ? "UNPAID"
          : "UNREACHABLE";
    if (outcome === "UNPAID" || outcome === "UNREACHABLE")
      console.error(
        JSON.stringify({
          event: "credits_not_charged",
          agencyId,
          action,
          outcome,
          status: res?.status ?? null,
          error: res?.json.error ?? res?.json.reason ?? null,
        }),
      );
    await record(agencyId, action, quantity, outcome, userId);
  } catch (error) {
    console.error("credits: spend failed", action, error);
  }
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

/** How often each daily count has been used today. */
async function usedToday(keys: string[], now = new Date()) {
  const from = Math.floor(now.getTime() / (DAY * 1000)) * DAY * 1000;
  const rows = keys.length
    ? await prisma.rateLimit.findMany({ where: { key: { in: keys } } })
    : [];
  return (key: string) => {
    const row = rows.find((r) => r.key === key);
    return row?.windowStart.getTime() === from ? row.count : 0;
  };
}

/** How much of today's limits has been used, for the Credits page. */
export async function usageToday(
  agencyId: string,
  userId: string,
  now = new Date(),
) {
  const count = await usedToday(
    [
      usageKey("assist", "user", userId),
      usageKey("assist", "org", agencyId),
      usageKey("texts", "org", agencyId),
    ],
    now,
  );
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
