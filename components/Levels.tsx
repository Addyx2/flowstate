// Readiness and Rapport shown as an icon and a word (D66), never a number.
import { cn } from "@/components/ui";
import type { RapportLevel, ReadinessLevel } from "@/lib/qualifiers";

const CIRCLE = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z";

const READINESS: Record<
  ReadinessLevel,
  { icon: string; text: string; bg: string; hint: string }
> = {
  Excellent: {
    icon: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
    text: "text-ok",
    bg: "bg-ok-soft",
    hint: "Nothing to watch",
  },
  Good: {
    icon: "M20 6 9 17l-5-5",
    text: "text-ok",
    bg: "bg-ok-soft",
    hint: "Small things to watch",
  },
  Fair: {
    icon: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    text: "text-warn",
    bg: "bg-warn-soft",
    hint: "Check before the day",
  },
  Poor: {
    icon: "M12 5v14M19 12l-7 7-7-7",
    text: "text-bad",
    bg: "bg-bad-soft",
    hint: "Likely to go wrong",
  },
  Blocked: {
    icon: `${CIRCLE}M4.9 4.9l14.2 14.2`,
    text: "text-bad",
    bg: "bg-bad-soft",
    hint: "A check is missing or expired",
  },
};

const RAPPORT: Record<
  RapportLevel,
  { icon: string; text: string; bg: string; hint: string }
> = {
  "Best pals": {
    icon: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
    text: "text-accent",
    bg: "bg-accent-soft",
    hint: "A strong, steady bond",
  },
  Strong: {
    icon: `${CIRCLE}M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01`,
    text: "text-ok",
    bg: "bg-ok-soft",
    hint: "Going well",
  },
  Steady: {
    icon: `${CIRCLE}M8 15h8M9 9h.01M15 9h.01`,
    text: "text-muted",
    bg: "bg-subtle",
    hint: "Fine, room to grow",
  },
  Lacking: {
    icon: `${CIRCLE}M16 16s-1.5-2-4-2-4 2-4 2M9 9h.01M15 9h.01`,
    text: "text-warn",
    bg: "bg-warn-soft",
    hint: "Worth a conversation",
  },
  New: {
    icon: "M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4",
    text: "text-faint",
    bg: "bg-subtle",
    hint: "No visits together yet",
  },
};

function Mark({
  d,
  text,
  bg,
  label,
  size,
  title,
}: {
  d: string;
  text: string;
  bg: string;
  label?: string;
  size: "sm" | "md";
  title: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", text)}
      title={title}
    >
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full",
          bg,
          size === "md" ? "h-8 w-8" : "h-5 w-5",
        )}
        aria-hidden
      >
        <svg
          viewBox="0 0 24 24"
          className={size === "md" ? "h-4 w-4" : "h-3 w-3"}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={d} />
        </svg>
      </span>
      {label ? (
        <span
          className={size === "md" ? "text-[14px] font-medium" : "text-[13px]"}
        >
          {label}
        </span>
      ) : (
        <span className="sr-only">{title}</span>
      )}
    </span>
  );
}

/** Readiness: Excellent, Good, Fair, Poor or Blocked. */
export function ReadinessMark({
  level,
  size = "sm",
  text = true,
}: {
  level: ReadinessLevel;
  size?: "sm" | "md";
  text?: boolean;
}) {
  const r = READINESS[level];
  return (
    <Mark
      d={r.icon}
      text={r.text}
      bg={r.bg}
      label={text ? level : undefined}
      size={size}
      title={`Readiness: ${level}. ${r.hint}`}
    />
  );
}

/** Rapport: Best pals, Strong, Steady, Lacking or New. */
export function RapportMark({
  level,
  size = "sm",
  text = true,
}: {
  level: RapportLevel;
  size?: "sm" | "md";
  text?: boolean;
}) {
  const r = RAPPORT[level];
  return (
    <Mark
      d={r.icon}
      text={r.text}
      bg={r.bg}
      label={text ? level : undefined}
      size={size}
      title={`Rapport: ${level}. ${r.hint}`}
    />
  );
}

/** A key to every level, for the Qualifiers tab. */
export function LevelKey() {
  return (
    <div className="grid gap-4 text-[13px] sm:grid-cols-2">
      <div>
        <p className="mb-2 text-[12px] text-faint">Readiness</p>
        <ul className="space-y-1.5">
          {(Object.keys(READINESS) as ReadinessLevel[]).map((l) => (
            <li key={l} className="flex items-center gap-2">
              <ReadinessMark level={l} />
              <span className="text-muted">{READINESS[l].hint}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-2 text-[12px] text-faint">Rapport</p>
        <ul className="space-y-1.5">
          {(Object.keys(RAPPORT) as RapportLevel[]).map((l) => (
            <li key={l} className="flex items-center gap-2">
              <RapportMark level={l} />
              <span className="text-muted">{RAPPORT[l].hint}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
