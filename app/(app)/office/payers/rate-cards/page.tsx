import { ActionForm } from "@/components/ActionForm";
import {
  Card,
  Field,
  inputClass,
  Page,
  PageHeader,
  Tabs,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money } from "@/lib/invoices";

import { saveRateCardAction } from "../actions";
import { PAYER_TABS } from "../tabs";

export const metadata = { title: "Rate cards" };
export const dynamic = "force-dynamic";

type Card = {
  id: string;
  name: string;
  weekdayPence: number;
  weekendPence: number | null;
  bankHolidayPence: number | null;
  minMinutes: number;
  roundTo: number;
  visitFeePence: number;
};
const pounds = (p: number | null) => (p === null ? "" : (p / 100).toFixed(2));

function RateCardForm({ card }: { card?: Card }) {
  return (
    <ActionForm
      action={saveRateCardAction}
      submit={card ? "Save rate card" : "Add rate card"}
    >
      {card ? <input type="hidden" name="id" value={card.id} /> : null}
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={80}
          defaultValue={card?.name}
          placeholder="e.g. Council framework 2026/27"
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Weekday, per hour (£)">
          <input
            name="weekday"
            required
            inputMode="decimal"
            defaultValue={pounds(card?.weekdayPence ?? null)}
            placeholder="24.50"
            className={inputClass}
          />
        </Field>
        <Field label="Weekend (£, blank = weekday)">
          <input
            name="weekend"
            inputMode="decimal"
            defaultValue={pounds(card?.weekendPence ?? null)}
            className={inputClass}
          />
        </Field>
        <Field label="Bank holiday (£, blank = weekend)">
          <input
            name="bankHoliday"
            inputMode="decimal"
            defaultValue={pounds(card?.bankHolidayPence ?? null)}
            className={inputClass}
          />
        </Field>
        <Field label="Shortest billed visit (minutes)">
          <input
            name="minMinutes"
            type="number"
            min={0}
            max={240}
            defaultValue={card?.minMinutes ?? 0}
            className={inputClass}
          />
        </Field>
        <Field label="Round time up to">
          <select
            name="roundTo"
            defaultValue={String(card?.roundTo ?? 1)}
            className={inputClass}
          >
            <option value="1">The minute</option>
            <option value="5">5 minutes</option>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">The hour</option>
          </select>
        </Field>
        <Field label="Fee per visit, e.g. travel (£)">
          <input
            name="visitFee"
            inputMode="decimal"
            defaultValue={card?.visitFeePence ? pounds(card.visitFeePence) : ""}
            className={inputClass}
          />
        </Field>
      </div>
    </ActionForm>
  );
}

/** Rate cards (D75): what payers are charged. */
export default async function RateCardsPage() {
  const user = await requireAdmin();
  const cards = await prisma.rateCard.findMany({
    where: { agencyId: user.agencyId },
    include: { _count: { select: { contracts: true } } },
    orderBy: { name: "asc" },
  });
  return (
    <Page>
      <PageHeader
        eyebrow="OFFICE // PAYERS"
        title="Rate cards"
        intro="What each payer is charged: an hourly rate for weekdays, weekends and bank holidays (your nation's, set in Account → Integrations), the shortest visit billed, how time rounds, and any fee per visit."
      />
      <Tabs tabs={PAYER_TABS} active="/office/payers/rate-cards" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {cards.length === 0 ? (
            <p className="text-[14px] text-muted">No rate cards yet.</p>
          ) : null}
          {cards.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[15px] font-medium text-ink">{c.name}</p>
                <p className="text-[12px] text-faint">
                  {c._count.contracts} contract
                  {c._count.contracts === 1 ? "" : "s"}
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
                {[
                  ["Weekday", `${money(c.weekdayPence)}/h`],
                  ["Weekend", `${money(c.weekendPence ?? c.weekdayPence)}/h`],
                  [
                    "Bank holiday",
                    `${money(c.bankHolidayPence ?? c.weekendPence ?? c.weekdayPence)}/h`,
                  ],
                  [
                    "Billing",
                    `${c.minMinutes ? `min ${c.minMinutes} min · ` : ""}${c.roundTo > 1 ? `round to ${c.roundTo} min` : "to the minute"}${c.visitFeePence ? ` · ${money(c.visitFeePence)} a visit` : ""}`,
                  ],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-faint">{k}</dt>
                    <dd className="text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <details className="mt-4 border-t border-line pt-3">
                <summary className="cursor-pointer text-[13px] text-accent">
                  Edit
                </summary>
                <div className="mt-3">
                  <RateCardForm card={c} />
                </div>
                {c._count.contracts ? (
                  <p className="mt-2 text-[12px] text-faint">
                    Changes apply to invoices drafted from now on. Invoices
                    already drafted keep their prices.
                  </p>
                ) : null}
              </details>
            </Card>
          ))}
        </div>
        <Card>
          <p className="mb-3 text-[15px] font-medium text-ink">New rate card</p>
          <RateCardForm />
        </Card>
      </div>
    </Page>
  );
}
