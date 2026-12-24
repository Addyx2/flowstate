// Turns a pasted or uploaded carers list into rows to create. Pure: nothing
// here touches the database, so a file can be checked before it's imported.
import { z } from "zod";

import { parseCsv, pick, rowToRecord } from "./csv";

export interface CarerRow {
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  postcode: string | null;
}

export interface ImportProblem {
  line: number;
  message: string;
}

const email = z.string().email();

export function readCarers(text: string): {
  rows: CarerRow[];
  problems: ImportProblem[];
} {
  const { headers, rows } = parseCsv(text);
  const out: CarerRow[] = [];
  const problems: ImportProblem[] = [];
  if (!headers.length)
    return { rows: out, problems: [{ line: 1, message: "The list is empty" }] };

  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const line = i + 2; // the header is line 1
    const r = rowToRecord(headers, row);
    let firstName = pick(r, [
      "firstName",
      "first name",
      "first",
      "forename",
      "given name",
    ]);
    let lastName = pick(r, [
      "lastName",
      "last name",
      "last",
      "surname",
      "family name",
    ]);
    const full = pick(r, ["name", "full name", "carer"]);
    if (!firstName && full) {
      const parts = full.trim().split(/\s+/);
      firstName = parts.shift() ?? "";
      lastName = lastName || parts.join(" ");
    }
    if (!firstName || !lastName) {
      problems.push({ line, message: "Needs a first and last name" });
      return;
    }
    const mail =
      pick(r, ["email", "email address", "e-mail"]).toLowerCase() || null;
    if (mail && !email.safeParse(mail).success) {
      problems.push({ line, message: `"${mail}" isn't a valid email` });
      return;
    }
    const key = mail ?? `${firstName} ${lastName}`.toLowerCase();
    if (seen.has(key)) {
      problems.push({ line, message: "Appears twice in the list" });
      return;
    }
    seen.add(key);
    out.push({
      firstName: firstName.slice(0, 60),
      lastName: lastName.slice(0, 60),
      email: mail,
      phone:
        pick(r, ["phone", "mobile", "mobile number", "telephone", "tel"]).slice(
          0,
          30,
        ) || null,
      jobTitle:
        pick(r, ["role", "job title", "jobTitle", "position"]).slice(0, 60) ||
        null,
      postcode:
        pick(r, ["postcode", "post code", "zip"]).toUpperCase().slice(0, 10) ||
        null,
    });
  });
  return { rows: out, problems };
}
