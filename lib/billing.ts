import { productApiJson } from "./aultrum-id";
import type { AllowanceView } from "./credits";
import { prisma } from "./db";
import { allow } from "./rate-limit";

// Plans and active carers (D77). A plan covers a number of active carers;
// those beyond it are billed by Aultrum ID as an Increased Allowance. Plans,
// prices and payment live in Aultrum ID: Flowstate counts the carers, reports
// them each day, and shows what Aultrum ID says.

const londonMonth = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
});

/** The Europe/London calendar month a moment falls in, as "2026-12". */
export const monthOf = (d: Date) => londonMonth.format(d).slice(0, 7);

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Carers who worked at least one visit in the month: checked in, or the visit was completed. */
export async function activeCarers(
  agencyId: string,
  month: string,
): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(DISTINCT "carerId")::int AS n FROM "Shift"
    WHERE "agencyId" = ${agencyId} AND "carerId" IS NOT NULL
      AND "status" <> 'CANCELLED' AND ("checkInAt" IS NOT NULL OR "status" = 'COMPLETED')
      AND to_char("startAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/London', 'YYYY-MM') = ${month}`;
  return rows[0]?.n ?? 0;
}

/** Tells Aultrum ID this month's and last month's active carers. */
export async function reportCarers(
  agency: { id: string; name: string },
  now = new Date(),
): Promise<boolean> {
  const month = monthOf(now);
  let ok = true;
  for (const m of [previousMonth(month), month]) {
    const res = await productApiJson("POST", "/allowance/carers", {
      orgId: agency.id,
      orgName: agency.name,
      month: m,
      active: await activeCarers(agency.id, m),
    });
    ok &&= res?.status === 200;
  }
  return ok;
}

/** Each organisation once a day, from the 15-minute scheduler. Stops when its time is up; the rest go next time. */
export async function reportAllCarers(budgetMs = 10_000, now = new Date()) {
  const stopAt = Date.now() + budgetMs;
  const agencies = await prisma.agency.findMany({
    where: { demoForId: null },
    select: { id: true, name: true },
  });
  let reported = 0;
  let failed = 0;
  for (const agency of agencies) {
    if (Date.now() > stopAt) break;
    if (!(await allow(`billing:carers:${agency.id}`, 1, 24 * 60 * 60, now)))
      continue;
    if (await reportCarers(agency, now)) reported++;
    else failed++;
  }
  if (failed)
    console.error(JSON.stringify({ event: "carers_not_reported", failed }));
  return { reported, failed };
}

/** What the plan covers against who has worked, or null when the plan has no carer number. */
export function carerCover(view: AllowanceView, active: number) {
  const plan = view.covered
    ? view.plans.find((p) => p.key === view.plan)
    : undefined;
  if (plan?.carers === undefined || view.extraCarerPence === undefined)
    return null;
  const extra = Math.max(0, active - plan.carers);
  return { included: plan.carers, extra, pence: extra * view.extraCarerPence };
}

export const pounds = (pence: number) =>
  `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0 })}`;

/** A Stripe Checkout page for a plan or a credit top-up, made by Aultrum ID. */
export async function checkoutUrl(
  agency: { id: string; name: string },
  what: { plan: string } | { pack: string },
  returnUrl: string,
  email: string,
): Promise<{ url: string } | { error: string }> {
  const res = await productApiJson<{ url?: string; error?: string }>(
    "POST",
    "/allowance/checkout",
    { orgId: agency.id, orgName: agency.name, ...what, returnUrl, email },
  );
  if (res?.status === 200 && res.json.url) return { url: res.json.url };
  if (res?.status === 503) return { error: "Payments aren't switched on yet." };
  return {
    error:
      (res?.status === 409 || res?.status === 400) && res.json.error
        ? res.json.error
        : "The payment page couldn't be opened. Please try again in a minute.",
  };
}
