import { ukDate } from "@/lib/invoices";

/** Pay-period shortcuts, as inclusive "YYYY-MM-DD" dates in UK time. */
export function presets(now = new Date()) {
  const t = new Date(
    `${now.toLocaleDateString("en-CA", { timeZone: "Europe/London" })}T12:00:00Z`,
  );
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const mon = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86_400_000);
  const firstThis = new Date(
    Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1, 12),
  );
  return [
    {
      label: "Last week",
      from: day(new Date(mon.getTime() - 7 * 86_400_000)),
      to: day(new Date(mon.getTime() - 86_400_000)),
    },
    {
      label: "Last month",
      from: day(
        new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1, 12)),
      ),
      to: day(new Date(firstThis.getTime() - 86_400_000)),
    },
    { label: "This month so far", from: day(firstThis), to: day(t) },
  ];
}

/** The pay period from ?from=&to= (inclusive), defaulting to last week. At most 92 days. */
export function period(
  params: { from?: string; to?: string },
  now = new Date(),
) {
  const fallback = presets(now)[0]!;
  const fromText =
    params.from && ukDate(params.from) ? params.from : fallback.from;
  const toText = params.to && ukDate(params.to) ? params.to : fallback.to;
  const from = ukDate(fromText)!;
  const next = new Date(`${toText}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const to = ukDate(next.toISOString().slice(0, 10))!; // the start of the day after "to"
  const valid = to > from && to.getTime() - from.getTime() <= 92 * 86_400_000;
  return { from, to, fromText, toText, valid };
}
