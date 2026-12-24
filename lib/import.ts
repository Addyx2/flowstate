// Spreadsheet import (carried over from Pleasant, adapted to Flowstate).
// Pure: reading and checking a file touches no database, so the wizard can
// show a preview before anything is written. Matching against existing
// Packages and carers happens in the import actions.
import {
  normalizeHeader,
  parseCsv,
  parseDate,
  parseMoney,
  parseTimeToMinutes,
  pick,
  rowToRecord,
  type ParsedCsv,
} from "./csv";
import { readCarers, type CarerRow } from "./import-carers";

export type ImportKind = "carers" | "packages" | "visits";

export const IMPORT_KINDS: {
  kind: ImportKind;
  label: string;
  columns: string;
  example: string;
}[] = [
  {
    kind: "carers",
    label: "Carers",
    columns:
      "First name, Last name (or Name), Email, Mobile, Role, Postcode, DBS expiry, Right to work expiry",
    example:
      "First name,Last name,Email,Mobile,Role,Postcode,DBS expiry\nGrace,Miller,grace@agency.co.uk,07700 900123,Care assistant,S10 2AA,12/06/2028",
  },
  {
    kind: "packages",
    label: "Packages",
    columns:
      "Name, Kind (care receiver or care home), Address, Postcode, Funding, Hourly rate, Access, Key person, Relationship, Key person phone",
    example:
      "Name,Kind,Address,Postcode,Funding,Hourly rate,Key person,Relationship\nMrs A.,Care receiver,12 Oak Road,S10 3JJ,City council,24.50,Helen A.,Daughter",
  },
  {
    kind: "visits",
    label: "Visits",
    columns:
      "Date, Start, End, Client (the Package's name), Carer (name or email), Role",
    example:
      "Date,Start,End,Client,Carer,Role\n02/12/2026,08:00,09:00,Mrs A.,Grace Miller,Care assistant",
  },
];

/** Columns that describe the person receiving care. Never imported (docs/scope.md). */
const CARE_RECORD_COLUMNS = [
  "needs",
  "careneeds",
  "condition",
  "conditions",
  "diagnosis",
  "diagnoses",
  "medication",
  "medications",
  "meds",
  "allergies",
  "allergy",
  "careplan",
  "carenotes",
  "notes",
  "healthnotes",
  "dnacpr",
  "mobility",
  "dementia",
  "nhsnumber",
  "dateofbirth",
  "dob",
  "gp",
  "risks",
  "riskassessment",
];

export interface ImportIssue {
  line: number;
  message: string;
}

export interface PackageDraft {
  kind: "CARE_RECEIVER" | "CARE_HOME";
  name: string;
  address: string | null;
  postcode: string | null;
  fundingBody: string | null;
  hourlyRate: number | null;
  accessInstructions: string | null;
  keyPerson: {
    name: string;
    relationship: string | null;
    phone: string | null;
    email: string | null;
  } | null;
}

export interface VisitDraft {
  line: number;
  startAt: Date;
  endAt: Date;
  packageName: string;
  carer: string | null;
  role: string | null;
}

export interface CarerDraft extends CarerRow {
  dbsExpiry: Date | null;
  rightToWorkExpiry: Date | null;
}

export interface ReadResult<T> {
  rows: T[];
  issues: ImportIssue[];
  /** Columns left out because they would be care records. */
  skippedColumns: string[];
  missingColumns: string[];
  total: number;
}

export function skippedCareColumns(headers: string[]): string[] {
  return headers.filter((h) =>
    CARE_RECORD_COLUMNS.includes(normalizeHeader(h)),
  );
}

const has = (parsed: ParsedCsv, aliases: string[]) =>
  parsed.headers.some((h) =>
    aliases.map(normalizeHeader).includes(normalizeHeader(h)),
  );

export function readPackages(text: string): ReadResult<PackageDraft> {
  const parsed = parseCsv(text);
  const NAME = [
    "name",
    "package",
    "client",
    "clientname",
    "service user",
    "serviceuser",
    "customer",
    "home",
    "care home",
  ];
  const out: PackageDraft[] = [];
  const issues: ImportIssue[] = [];
  const missing = has(parsed, NAME) ? [] : ["Name"];
  const seen = new Set<string>();
  if (!missing.length) {
    parsed.rows.forEach((row, i) => {
      const line = i + 2;
      const r = rowToRecord(parsed.headers, row);
      const name = pick(r, NAME).slice(0, 60);
      if (!name) return issues.push({ line, message: "Name is missing" });
      if (seen.has(name.toLowerCase()))
        return issues.push({ line, message: `"${name}" appears twice` });
      seen.add(name.toLowerCase());
      const rateRaw = pick(r, [
        "hourly rate",
        "rate",
        "charge rate",
        "hourlyrate",
      ]);
      const rate = rateRaw ? parseMoney(rateRaw) : null;
      if (rateRaw && rate === null)
        return issues.push({
          line,
          message: `Hourly rate "${rateRaw}" isn't a number`,
        });
      const kp = pick(r, [
        "key person",
        "keyperson",
        "next of kin",
        "nextofkin",
        "family contact",
        "contact",
      ]);
      out.push({
        kind: /home|residential|nursing/i.test(
          pick(r, ["kind", "type", "service type", "setting"]),
        )
          ? "CARE_HOME"
          : "CARE_RECEIVER",
        name,
        address:
          pick(r, ["address", "address line 1", "street"]).slice(0, 200) ||
          null,
        postcode:
          pick(r, ["postcode", "post code", "zip"])
            .toUpperCase()
            .slice(0, 10) || null,
        fundingBody:
          pick(r, [
            "funding",
            "funding body",
            "funder",
            "paid by",
            "commissioner",
          ]).slice(0, 80) || null,
        hourlyRate: rate,
        accessInstructions:
          pick(r, [
            "access",
            "access instructions",
            "key safe",
            "keysafe",
            "entry",
          ]).slice(0, 300) || null,
        keyPerson: kp
          ? {
              name: kp.slice(0, 80),
              relationship:
                pick(r, ["relationship", "key person relationship"]).slice(
                  0,
                  40,
                ) || null,
              phone:
                pick(r, [
                  "key person phone",
                  "contact phone",
                  "next of kin phone",
                ]).slice(0, 30) || null,
              email:
                pick(r, [
                  "key person email",
                  "contact email",
                  "next of kin email",
                ])
                  .toLowerCase()
                  .slice(0, 120) || null,
            }
          : null,
      });
    });
  }
  return {
    rows: out,
    issues,
    skippedColumns: skippedCareColumns(parsed.headers),
    missingColumns: missing,
    total: parsed.rows.length,
  };
}

export function readVisits(text: string): ReadResult<VisitDraft> {
  const parsed = parseCsv(text);
  const DATE = ["date", "visit date", "shift date", "start date", "day"];
  const START = ["start", "start time", "from", "time from", "planned start"];
  const END = ["end", "end time", "to", "time to", "planned end"];
  const CLIENT = [
    "client",
    "client name",
    "service user",
    "serviceuser",
    "customer",
    "package",
    "name",
  ];
  const missing = [
    ...(has(parsed, DATE) ? [] : ["Date"]),
    ...(has(parsed, START) ? [] : ["Start"]),
    ...(has(parsed, END) ? [] : ["End"]),
    ...(has(parsed, CLIENT) ? [] : ["Client"]),
  ];
  const out: VisitDraft[] = [];
  const issues: ImportIssue[] = [];
  if (!missing.length) {
    parsed.rows.forEach((row, i) => {
      const line = i + 2;
      const r = rowToRecord(parsed.headers, row);
      const dateRaw = pick(r, DATE);
      const date = parseDate(dateRaw);
      if (!date)
        return issues.push({
          line,
          message: dateRaw
            ? `Date "${dateRaw}" isn't readable (use DD/MM/YYYY)`
            : "Date is missing",
        });
      const startRaw = pick(r, START);
      const endRaw = pick(r, END);
      const startMins = parseTimeToMinutes(startRaw);
      const endMins = parseTimeToMinutes(endRaw);
      if (startMins === null || endMins === null)
        return issues.push({
          line,
          message: "Start and end need to be times like 08:00",
        });
      if (startMins === endMins)
        return issues.push({ line, message: "Start and end are the same" });
      const length =
        endMins > startMins ? endMins - startMins : endMins + 1440 - startMins;
      if (length > 16 * 60)
        return issues.push({
          line,
          message: "Longer than 16 hours — check the times",
        });
      const packageName = pick(r, CLIENT).slice(0, 60);
      if (!packageName)
        return issues.push({ line, message: "Client is missing" });
      const startAt = new Date(date);
      startAt.setHours(Math.floor(startMins / 60), startMins % 60, 0, 0);
      const endAt = new Date(startAt.getTime() + length * 60_000);
      out.push({
        line,
        startAt,
        endAt,
        packageName,
        carer:
          pick(r, [
            "carer",
            "carer name",
            "staff",
            "staff name",
            "worker",
            "employee",
            "carer email",
            "email",
          ]).slice(0, 120) || null,
        role:
          pick(r, ["role", "job title", "visit type", "position"]).slice(
            0,
            60,
          ) || null,
      });
    });
  }
  return {
    rows: out,
    issues,
    skippedColumns: skippedCareColumns(parsed.headers),
    missingColumns: missing,
    total: parsed.rows.length,
  };
}

export function readCarerImport(text: string): ReadResult<CarerDraft> {
  const parsed = parseCsv(text);
  const { rows, problems } = readCarers(text);
  // Re-read the expiry columns for each kept row, by its position in the file.
  const byKey = new Map<string, Record<string, string>>();
  for (const row of parsed.rows) {
    const r = rowToRecord(parsed.headers, row);
    const email = pick(r, ["email", "email address", "e-mail"]).toLowerCase();
    const name =
      `${pick(r, ["firstName", "first name", "first", "forename"])} ${pick(r, ["lastName", "last name", "surname"])}`
        .trim()
        .toLowerCase();
    if (email) byKey.set(email, r);
    if (name) byKey.set(name, r);
  }
  const issues: ImportIssue[] = [...problems];
  const out: CarerDraft[] = rows.map((c) => {
    const r =
      (c.email && byKey.get(c.email)) ||
      byKey.get(`${c.firstName} ${c.lastName}`.toLowerCase()) ||
      {};
    return {
      ...c,
      dbsExpiry: parseDate(
        pick(r, ["dbs expiry", "dbs expiry date", "dbs date", "dbs renewal"]),
      ),
      rightToWorkExpiry: parseDate(
        pick(r, ["right to work expiry", "rtw expiry", "visa expiry"]),
      ),
    };
  });
  const missing = parsed.headers.length ? [] : ["First name", "Last name"];
  return {
    rows: out,
    issues,
    skippedColumns: skippedCareColumns(parsed.headers),
    missingColumns: missing,
    total: parsed.rows.length,
  };
}

export function readImport(
  kind: ImportKind,
  text: string,
): ReadResult<CarerDraft | PackageDraft | VisitDraft> {
  return kind === "carers"
    ? readCarerImport(text)
    : kind === "packages"
      ? readPackages(text)
      : readVisits(text);
}

/** How a visit's carer column names a carer: an email, or "First Last". */
export function carerKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The file as it may be stored: care-record columns removed. A checked file
 * is held until it's imported, and must never hold care records either.
 */
export function withoutCareColumns(text: string): string {
  const parsed = parseCsv(text);
  const keep = parsed.headers
    .map((h, i) => (CARE_RECORD_COLUMNS.includes(normalizeHeader(h)) ? -1 : i))
    .filter((i) => i >= 0);
  if (keep.length === parsed.headers.length) return text;
  // Plain CSV quoting: the text must come back exactly as uploaded (no spreadsheet-safety prefixes).
  const cell = (v: string) =>
    /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const line = (cells: string[]) =>
    keep.map((i) => cell(cells[i] ?? "")).join(",");
  return [line(parsed.headers), ...parsed.rows.map(line)].join("\n") + "\n";
}
