import Link from "next/link";

import { ActionForm } from "@/components/ActionForm";
import {
  Badge,
  Card,
  cn,
  Empty,
  Field,
  ghostButtonClass,
  inputClass,
  Page,
  PageHeader,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { assess, MAX_MILES, SLOTS, type Slot, type Verdict } from "@/lib/bids";
import { prisma } from "@/lib/db";
import { fmtDate } from "@/lib/format";

import {
  addReferral,
  decide,
  makePackage,
  recordBid,
  removeReferral,
} from "./actions";

export const metadata = { title: "Bid" };
export const dynamic = "force-dynamic";

const VERDICT: Record<Verdict, { label: string; tone: "ok" | "warn" | "bad" }> =
  {
    attainable: { label: "Attainable", tone: "ok" },
    partly: { label: "Partly", tone: "warn" },
    "not yet": { label: "Not yet", tone: "bad" },
  };
const STATUS: Record<
  string,
  { label: string; tone: "info" | "ok" | "muted" | "warn" }
> = {
  NEW: { label: "New", tone: "info" },
  BID: { label: "Bid sent", tone: "info" },
  WON: { label: "Won", tone: "ok" },
  LOST: { label: "Lost", tone: "muted" },
  PASSED: { label: "Passed on", tone: "muted" },
};
const SLOT_TONE = { covered: "ok", partly: "warn", none: "bad" } as const;
const SLOT_WORD = {
  covered: "Covered",
  partly: "Partly",
  none: "Nobody",
} as const;

export default async function BidsPage({
  searchParams,
}: {
  searchParams: Promise<{ r?: string }>;
}) {
  const user = await requireAdmin();
  const selectedId = (await searchParams).r;
  const referrals = await prisma.referral.findMany({
    where: { agencyId: user.agencyId },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });
  const open = referrals.filter(
    (r) => r.status === "NEW" || r.status === "BID",
  );
  const verdicts = new Map(
    await Promise.all(
      open.map(
        async (r) => [r.id, (await assess(user.agencyId, r)).verdict] as const,
      ),
    ),
  );
  const selected = referrals.find((r) => r.id === selectedId) ?? null;
  const check = selected ? await assess(user.agencyId, selected) : null;
  const weekday = (d: Date) =>
    d.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Europe/London",
    });

  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // BID"
        title="Bid"
        intro="Referrals to bid for, such as hospital discharges, and whether you can cover them with the carers you have. Enter the logistics only: clinical detail stays in the commissioner's system."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {selected && check ? (
            <Card className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-serif text-[24px] text-ink">
                    {selected.reference}{" "}
                    <span className="text-[16px] text-muted">
                      from {selected.source}
                    </span>
                  </p>
                  <p className="text-[14px] text-muted">
                    {selected.postcode} ·{" "}
                    {selected.slots
                      .map((s) => SLOTS[s as Slot]?.label)
                      .join(", ")}{" "}
                    · {selected.minutesPerVisit} min
                    {selected.carersPerVisit === 2 ? " · double-up" : ""} · from{" "}
                    {weekday(selected.startDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={VERDICT[check.verdict].tone} raw>
                    {VERDICT[check.verdict].label}
                  </Badge>
                  <Badge tone={STATUS[selected.status]!.tone} raw>
                    {STATUS[selected.status]!.label}
                  </Badge>
                </div>
              </div>
              {!check.located ? (
                <p className="mt-3 text-[14px] text-warn">
                  The area couldn&apos;t be looked up, so distances aren&apos;t
                  known. Check the postcode.
                </p>
              ) : null}

              <div className="mt-5 space-y-4">
                {check.slots.map((s) => (
                  <div
                    key={s.slot}
                    className="rounded-xl border border-line p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[15px] font-medium text-ink">
                        {SLOTS[s.slot].label}{" "}
                        <span className="text-[13px] font-normal text-muted">
                          {String(SLOTS[s.slot].from).padStart(2, "0")}:00–
                          {SLOTS[s.slot].to}:00
                        </span>
                      </p>
                      <Badge tone={SLOT_TONE[s.verdict]} raw>
                        {SLOT_WORD[s.verdict]}
                      </Badge>
                    </div>
                    <p className="text-[14px] text-ink">
                      {s.everyDay.length
                        ? `Free every day: ${s.everyDay.map((c) => `${c.name} (${c.miles} mi)`).join(", ")}.`
                        : "Nobody is free every day."}
                    </p>
                    {s.someDays.length ? (
                      <p className="text-[13px] text-muted">
                        Some days:{" "}
                        {s.someDays
                          .map(
                            (c) =>
                              `${c.name} (${c.freeDays} of 7, ${c.miles} mi)`,
                          )
                          .join(", ")}
                        .
                      </p>
                    ) : null}
                    {s.excluded.length ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer list-none text-[12px] text-accent marker:hidden">
                          Why others can&apos;t ({s.excluded.length})
                        </summary>
                        <ul className="mt-1 text-[12px] text-muted">
                          {s.excluded.map((e) => (
                            <li key={e.name}>
                              {e.name}: {e.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[12px] text-faint">
                Checked over the first seven days: carers with DBS and right to
                work in date on the start date, within {MAX_MILES} miles
                (straight line), with a free gap for the visit in the slot, and
                under their weekly hours limit.
                {selected.carersPerVisit === 2
                  ? " A double-up needs two free every day."
                  : ""}
              </p>

              <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                {selected.status === "NEW" || selected.status === "BID" ? (
                  <>
                    <ActionForm
                      action={recordBid}
                      submit={
                        selected.status === "BID"
                          ? "Update bid"
                          : "Record our bid"
                      }
                      className="flex items-end gap-2 space-y-0"
                    >
                      <input type="hidden" name="id" value={selected.id} />
                      <Field label="Our rate £/hour">
                        <input
                          name="rate"
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={
                            selected.bidRatePence
                              ? (selected.bidRatePence / 100).toFixed(2)
                              : ""
                          }
                          className={`${inputClass} w-28`}
                        />
                      </Field>
                    </ActionForm>
                    {(["WON", "LOST", "PASSED"] as const).map((to) => (
                      <form key={to} action={decide}>
                        <input type="hidden" name="id" value={selected.id} />
                        <input type="hidden" name="status" value={to} />
                        <button className={ghostButtonClass}>
                          {
                            {
                              WON: "We won it",
                              LOST: "We lost it",
                              PASSED: "Pass on it",
                            }[to]
                          }
                        </button>
                      </form>
                    ))}
                  </>
                ) : null}
                {selected.status === "WON" && !selected.packageId ? (
                  <form action={makePackage}>
                    <input type="hidden" name="id" value={selected.id} />
                    <button className="rounded-lg bg-ink px-3.5 py-2 text-sm font-medium text-white hover:bg-black">
                      Create the Package
                    </button>
                  </form>
                ) : null}
                {selected.packageId ? (
                  <Link
                    href={`/workforce/teams/${selected.packageId}`}
                    className="text-[14px] text-accent hover:underline"
                  >
                    Open its Package →
                  </Link>
                ) : null}
                <form action={removeReferral} className="ml-auto">
                  <input type="hidden" name="id" value={selected.id} />
                  <button className="text-[13px] text-muted hover:text-bad">
                    Remove
                  </button>
                </form>
              </div>
            </Card>
          ) : null}

          <section aria-labelledby="refs">
            <h2 id="refs" className="mb-3 font-serif text-[22px] text-ink">
              Referrals
            </h2>
            {referrals.length === 0 ? (
              <Empty>No referrals yet. Add one when it comes in.</Empty>
            ) : null}
            <div className="space-y-2">
              {referrals.map((r) => {
                const v = verdicts.get(r.id);
                return (
                  <Link
                    key={r.id}
                    href={`?r=${r.id}`}
                    scroll={false}
                    className="block"
                  >
                    <Card
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-faint",
                        r.id === selected?.id && "border-ink",
                      )}
                    >
                      <div>
                        <p className="text-[15px] text-ink">
                          {r.reference}{" "}
                          <span className="text-[13px] text-muted">
                            · {r.source}
                          </span>
                        </p>
                        <p className="text-[13px] text-muted">
                          {r.postcode} · {r.slots.length} visit
                          {r.slots.length === 1 ? "" : "s"} a day · from{" "}
                          {fmtDate(r.startDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {v ? (
                          <Badge tone={VERDICT[v].tone} raw>
                            {VERDICT[v].label}
                          </Badge>
                        ) : null}
                        <Badge tone={STATUS[r.status]!.tone} raw>
                          {STATUS[r.status]!.label}
                        </Badge>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        <aside>
          <Card className="p-5">
            <p className="mb-1 text-[15px] font-medium text-ink">
              Add a referral
            </p>
            <p className="mb-3 text-[12px] text-faint">
              Logistics only. Don&apos;t enter anyone&apos;s name, health, needs
              or condition.
            </p>
            <ActionForm action={addReferral} submit="Add and check">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Their reference">
                  <input
                    name="reference"
                    required
                    maxLength={40}
                    className={inputClass}
                  />
                </Field>
                <Field label="Area or postcode">
                  <input
                    name="postcode"
                    required
                    maxLength={8}
                    placeholder="S10"
                    className={inputClass}
                  />
                </Field>
              </div>
              <Field label="From">
                <input
                  name="source"
                  required
                  maxLength={80}
                  placeholder="City council discharge team"
                  className={inputClass}
                />
              </Field>
              <fieldset>
                <legend className="mb-1 text-[13px] text-muted">
                  Visits each day
                </legend>
                <div className="flex flex-wrap gap-3">
                  {(Object.keys(SLOTS) as Slot[]).map((s) => (
                    <label
                      key={s}
                      className="flex items-center gap-1.5 text-[14px] text-ink"
                    >
                      <input
                        type="checkbox"
                        name="slots"
                        value={s}
                        defaultChecked={s === "MORNING" || s === "BED"}
                      />{" "}
                      {SLOTS[s].label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Minutes a visit">
                  <input
                    name="minutesPerVisit"
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    defaultValue={30}
                    className={inputClass}
                  />
                </Field>
                <Field label="Carers a visit">
                  <select
                    name="carersPerVisit"
                    defaultValue="1"
                    className={inputClass}
                  >
                    <option value="1">One</option>
                    <option value="2">Two (double-up)</option>
                  </select>
                </Field>
                <Field label="Start date">
                  <input
                    name="startDate"
                    type="date"
                    required
                    className={inputClass}
                  />
                </Field>
                <Field label="Funding body">
                  <input
                    name="fundingBody"
                    maxLength={80}
                    className={inputClass}
                  />
                </Field>
              </div>
            </ActionForm>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
