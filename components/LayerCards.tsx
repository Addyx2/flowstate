import Link from "next/link";

import type { Layer } from "@/lib/qualifiers";

/** The Aultrum Layers as sliding cards, each listing what's flagged (D14). */
export function LayerCards({
  layers,
  max = 4,
}: {
  layers: Layer[];
  max?: number;
}) {
  return (
    <div className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-2">
      {layers.map((l) => {
        const blocks = l.flags.filter((f) => f.severity === "block").length;
        return (
          <section
            key={l.id}
            className="w-[320px] shrink-0 snap-start rounded-2xl border border-line bg-card p-4 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-callout font-medium text-ink">{l.name}</h3>
                <p className="mt-1 text-caption text-muted">
                  {l.measures}
                </p>
              </div>
              <span
                className={`font-serif text-title1 leading-none ${l.flags.length ? "text-ink" : "text-ok"}`}
              >
                {l.flags.length}
              </span>
            </div>
            {blocks ? (
              <p className="mt-3 inline-block rounded-full bg-bad-soft px-2 py-1 text-caption text-bad">
                {blocks} blocking a booking
              </p>
            ) : null}
            {l.flags.length === 0 ? (
              <p className="mt-4 text-body text-ok">Nothing flagged.</p>
            ) : null}
            <ul className="mt-4 space-y-3">
              {l.flags.slice(0, max).map((f) => (
                <li
                  key={f.id}
                  className="border-t border-divider pt-3 text-body"
                >
                  <Link
                    href={f.href}
                    className="tap flex items-center gap-2 text-ink hover:text-accent"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${f.severity === "block" ? "bg-bad" : "bg-warn"}`}
                    />
                    {f.subject}
                  </Link>
                  <p className="mt-1 pl-4 text-caption text-muted">
                    {f.reason}
                  </p>
                </li>
              ))}
            </ul>
            {l.flags.length > max ? (
              <details className="mt-3 text-body">
                <summary className="tap cursor-pointer text-body text-accent">
                  {l.flags.length - max} more
                </summary>
                <ul className="mt-2 space-y-3">
                  {l.flags.slice(max).map((f) => (
                    <li key={f.id} className="border-t border-divider pt-3">
                      <Link
                        href={f.href}
                        className="tap text-ink hover:text-accent"
                      >
                        {f.subject}
                      </Link>
                      <p className="mt-1 text-caption text-muted">
                        {f.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
