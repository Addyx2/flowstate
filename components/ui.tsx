// Shared building blocks: warm canvas, white rounded cards, serif headings,
// quiet labels. Tokens live in app/globals.css.
import Link from "next/link";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

/** Text written in capitals, in sentence case; anything else as written, so names keep theirs. */
function sentence(children: React.ReactNode): React.ReactNode {
  const parts = Array.isArray(children) ? children : [children];
  if (!parts.every((p) => typeof p === "string" || typeof p === "number"))
    return children;
  const text = parts.join("");
  const plain = /[a-z]/.test(text) ? text : text.toLowerCase();
  return plain.replace(/^\w/, (c) => c.toUpperCase());
}

/** "SHIFTS // OPEN" → "Shifts · Open" */
function crumb(eyebrow: string) {
  return eyebrow
    .split("//")
    .map((p) =>
      p
        .trim()
        .toLowerCase()
        .replace(/^\w/, (c) => c.toUpperCase()),
    )
    .filter(Boolean)
    .join("  ·  ");
}

export function PageHeader({
  eyebrow,
  title,
  intro,
  actions,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="mb-2 text-body text-faint">{crumb(eyebrow)}</p>
        <h1 className="font-serif text-title1 text-ink">
          {title}
        </h1>
        {intro ? (
          <p className="mt-2 max-w-2xl text-callout text-muted">{intro}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pt-12">{children}</div>
  );
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("rounded-2xl border border-line bg-card p-4 sm:p-6", className)}
    >
      {children}
    </div>
  );
}

/** A card's title. */
export function Label({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-callout font-medium text-ink">
      {sentence(children)}
    </h2>
  );
}

const TONES = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-accent-soft text-accent",
  muted: "bg-subtle text-muted",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({
  tone = "muted",
  raw = false,
  children,
}: {
  tone?: Tone;
  raw?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full px-2 py-1 text-caption font-medium",
        TONES[tone],
      )}
    >
      {raw ? children : sentence(children)}
    </span>
  );
}

export function Table({
  head,
  children,
  empty,
}: {
  head: string[];
  children: React.ReactNode;
  empty?: string;
}) {
  const hasRows = Array.isArray(children)
    ? children.some(Boolean)
    : Boolean(children);
  return (
    <div
      role="group"
      aria-label={`Table: ${head.filter(Boolean).join(", ")}`}
      tabIndex={0}
      className="relative overflow-x-auto rounded-2xl border border-line bg-card"
    >
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-line text-left">
            {head.map((h) => (
              <th
                key={h}
                scope="col"
                className="px-4 py-3 text-caption font-normal text-faint"
              >
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hasRows ? (
            children
          ) : (
            <tr>
              <td
                colSpan={head.length}
                className="px-4 py-12 text-center text-muted"
              >
                {empty ?? "Nothing here yet."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Td({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td
      className={cn("border-t border-divider px-4 py-3 align-top", className)}
    >
      {children}
    </td>
  );
}

// Controls (docs/design/system.md): 40px high, 32px where they repeat in a row,
// 44px by touch. The focus ring comes from globals.css.
const control =
  "inline-flex items-center justify-center gap-2 rounded-lg text-body transition disabled:opacity-50";
export const inputClass =
  "min-h-control w-full rounded-lg border border-edge bg-field px-3 py-2 text-body text-ink transition placeholder:text-faint focus:border-accent";
/** The one main action on a screen. */
export const buttonClass = `${control} min-h-control bg-ink px-4 py-2 font-medium text-white hover:bg-black`;
/** Everything else. */
export const ghostButtonClass = `${control} min-h-control border border-line bg-card px-4 py-2 text-ink hover:border-faint`;
/** An action repeated on every row or card. */
export const smallButtonClass = `${control} min-h-control-sm border border-line bg-card px-3 py-1 text-ink hover:border-faint`;
/** A filter: one of several, the chosen one filled in. */
export const chipClass = (on: boolean) =>
  cn(
    "inline-flex min-h-control-sm items-center gap-1 rounded-full border px-3 py-1 text-body transition disabled:opacity-50",
    on
      ? "border-ink bg-ink text-white"
      : "border-line bg-card text-muted hover:border-faint hover:text-ink",
  );
/** Views of the same thing, side by side in one box. */
export const segmentsClass =
  "inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-card p-1";
export const segmentClass = (on: boolean) =>
  cn(
    "inline-flex min-h-control-sm items-center gap-2 rounded-lg px-3 py-1 text-body transition",
    on ? "bg-ink text-white" : "text-muted hover:bg-hover hover:text-ink",
  );
/** Main content with one side column, always 320px, below it until there's room. */
export const splitClass =
  "grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]";
/** A message in a box; pair with a tone. */
export const noticeClass = {
  ok: "rounded-lg bg-ok-soft px-4 py-3 text-body text-ok",
  warn: "rounded-lg bg-warn-soft px-4 py-3 text-body text-warn",
  bad: "rounded-lg bg-bad-soft px-4 py-3 text-body text-bad",
  info: "rounded-lg bg-subtle px-4 py-3 text-body text-ink",
} as const;
export const linkClass =
  "tap text-accent underline-offset-2 hover:underline";

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-body text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Tabs({
  tabs,
  active,
}: {
  tabs: { href: string; label: string; count?: number }[];
  active: string;
}) {
  return (
    <nav className={cn("mb-6", segmentsClass)}>
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active === t.href ? "page" : undefined}
          className={segmentClass(active === t.href)}
        >
          {t.label}
          {t.count !== undefined ? (
            <span className={active === t.href ? "text-white/80" : "text-faint"}>
              {t.count}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/50 p-12 text-center text-body text-muted">
      {children}
    </div>
  );
}

export function Details({
  summary,
  children,
}: {
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-xl border border-line bg-card">
      <summary className="cursor-pointer list-none px-4 py-3 text-body text-ink marker:hidden">
        <span className="mr-2 inline-block text-faint transition group-open:rotate-90">
          ›
        </span>
        {summary}
      </summary>
      <div className="border-t border-line p-4">{children}</div>
    </details>
  );
}
