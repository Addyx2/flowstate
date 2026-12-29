// How the audit trail is grouped and exported (carried over from Pleasant).
// Shared by Account → Settings → Audit log and its CSV export.
import { csvCell } from "./csv";

/** Areas of the trail; each covers one or more action prefixes ("shift.book" → "shift"). */
export const AUDIT_AREAS = [
  { key: "signin", label: "Sign-in", prefixes: ["auth"] },
  { key: "organisation", label: "Organisation", prefixes: ["user", "agency"] },
  { key: "carers", label: "Carers", prefixes: ["carer", "check"] },
  {
    key: "packages",
    label: "Packages and teams",
    prefixes: ["package", "team", "keyperson"],
  },
  { key: "shifts", label: "Shifts", prefixes: ["shift", "rota", "request", "decision"] },
  { key: "cases", label: "Cases", prefixes: ["case"] },
  {
    key: "links",
    label: "Links and praise",
    prefixes: ["link", "praise", "signal"],
  },
  { key: "imports", label: "Imports", prefixes: ["import"] },
  { key: "assist", label: "Assist", prefixes: ["assist"] },
  { key: "notes", label: "Notepads", prefixes: ["note"] },
  { key: "associate", label: "Associate", prefixes: ["routine", "directive", "memory"] },
  { key: "pushbots", label: "Pushbots", prefixes: ["pushbot"] },
  { key: "elements", label: "Elements add-ons", prefixes: ["element"] },
  {
    key: "office",
    label: "Office",
    prefixes: ["inbox", "invoice", "payroll", "bid", "payer", "contract", "ratecard"],
  },
  { key: "supply", label: "Supply", prefixes: ["supply"] },
  { key: "integrations", label: "Integrations", prefixes: ["integration"] },
  { key: "settings", label: "Settings", prefixes: ["settings"] },
] as const;

export type AuditArea = (typeof AUDIT_AREAS)[number]["key"];

export function isAuditArea(value: unknown): value is AuditArea {
  return AUDIT_AREAS.some((a) => a.key === value);
}

export function areaOf(action: string): string {
  const prefix = action.split(".")[0];
  return (
    AUDIT_AREAS.find((a) => (a.prefixes as readonly string[]).includes(prefix))
      ?.label ?? prefix
  );
}

/** Prisma filter for an area's actions. */
export function areaWhere(area: AuditArea | null) {
  if (!area) return {};
  const prefixes = AUDIT_AREAS.find((a) => a.key === area)!.prefixes;
  return { OR: prefixes.map((p) => ({ action: { startsWith: `${p}.` } })) };
}

/** Changes an admin should notice when skimming: who can sign in, and how. */
const SENSITIVE = new Set([
  "auth.locked",
  "user.role",
  "user.deactivate",
  "user.reactivate",
  "user.password_link",
  "agency.two_step",
  "settings.audit_export",
]);

export function isSensitive(action: string): boolean {
  return SENSITIVE.has(action);
}

export interface AuditRow {
  createdAt: Date;
  actorEmail: string | null;
  action: string;
  summary: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
}

/** The trail as CSV. Cells are made safe to open in a spreadsheet (no formulas). */
export function auditCsv(rows: AuditRow[]): string {
  const header = [
    "timestamp",
    "who",
    "area",
    "action",
    "what_happened",
    "target_type",
    "target_id",
    "ip",
  ];
  const lines = rows.map((e) =>
    [
      e.createdAt.toISOString(),
      e.actorEmail ?? "System",
      areaOf(e.action),
      e.action,
      e.summary,
      e.targetType,
      e.targetId,
      e.ip,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
