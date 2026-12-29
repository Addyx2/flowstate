import Link from "next/link";

import { cn, Details, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { efficiency, EMPATHY_DAYS, ENOUGH, FIELDS, PERIOD_DAYS } from "@/lib/efficiency";

export const metadata = { title: "Efficiency" };
export const dynamic = "force-dynamic";

/** Persona's library of what quality social care looks like beyond the Layers (D93). */
export default async function EfficiencyPage() {
  const user = await requireOffice();
  const { readings, talks } = await efficiency(user.agencyId);
  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // EFFICIENCY"
        title="Efficiency"
        intro="The Aultrum Layers check that a booking is right. This library looks at how the care around people is going: the last four weeks, against the four before. It's for improving arrangements, not for scoring carers."
      />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {FIELDS.map((f) => {
          const r = readings.find((x) => x.id === f.id)!;
          const move = r.now !== null && r.before !== null ? r.now - r.before : null;
          return (
            <li key={f.id} className="grid gap-x-8 gap-y-3 p-5 sm:grid-cols-[1fr_11rem]">
              <div className="min-w-0">
                <h2 className="font-serif text-[21px]">{f.name}</h2>
                <p className="text-sm text-muted">{f.measures}</p>
                {r.look.length ? (
                  <p className="mt-2 text-sm">
                    Look first at{" "}
                    {r.look.map((l, i) => (
                      <span key={l.href}>
                        {i ? ", " : ""}
                        <Link href={l.href} className="text-accent hover:underline">
                          {l.label}
                        </Link>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
              <div className="sm:text-right">
                {r.now === null ? (
                  <p className="text-sm text-muted">
                    Not enough to say yet: {r.of} of the {ENOUGH} it needs
                  </p>
                ) : (
                  <>
                    <p className="font-serif text-[30px] leading-none">{r.now}%</p>
                    <p className={cn("mt-1 text-[13px]", move && move >= 3 ? "text-ok" : move && move <= -3 ? "text-warn" : "text-muted")}>
                      {move === null ? `of ${r.of}` : Math.abs(move) < 3 ? `about the same, of ${r.of}` : `${move > 0 ? "up" : "down"} from ${r.before}%, of ${r.of}`}
                    </p>
                  </>
                )}
              </div>
              <div className="sm:col-span-2">
                <Details summary="Why it matters, and what it can't tell you">
                  <div className="space-y-2 text-sm text-muted">
                    <p>{f.why}</p>
                    <p>{f.limits}</p>
                    <p>
                      {f.sources.map((s, i) => (
                        <span key={s.url}>
                          {i ? " · " : "Source: "}
                          <a href={s.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                            {s.title}
                          </a>
                        </span>
                      ))}
                    </p>
                  </div>
                </Details>
              </div>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="talks" className="mt-10">
        <h2 id="talks" className="font-serif text-[21px]">
          Worth a conversation
        </h2>
        <p className="mb-3 text-sm text-muted">Carers with two or more concerns in {EMPATHY_DAYS} days, by name. A starting point for support, not a verdict. Hear their side first.</p>
        {talks.length ? (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {talks.map((t) => (
              <li key={t.carerId} className="px-5 py-4">
                <Link href={`/workforce/directory/${t.carerId}`} className="hover:text-accent">
                  {t.name}
                </Link>
                <span className="text-sm text-muted">: {t.said}</span>
                <p className="mt-1 text-sm text-muted">{t.idea}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">Nobody right now.</p>
        )}
      </section>
      <p className="mt-6 text-xs text-muted">Figures cover {PERIOD_DAYS} days, except empathy. They help you see what to look at. They don&apos;t show that care meets any standard.</p>
    </Page>
  );
}
