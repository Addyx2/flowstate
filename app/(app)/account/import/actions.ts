"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { skippedCareColumns, withoutCareColumns, type ImportKind } from "@/lib/import";
import { apply, plan, type ImportPlan } from "@/lib/import-run";

export interface CheckState {
  error?: string;
  plan?: ImportPlan;
  sessionId?: string;
}

const MAX_BYTES = 2_000_000;
const kindOf = (v: FormDataEntryValue | null): ImportKind => (v === "packages" || v === "visits" ? v : "carers");

/** Step 1: read the file and say what would happen. Nothing is written except the held file. */
export async function checkImport(_prev: CheckState, formData: FormData): Promise<CheckState> {
  const user = await requireAdmin();
  const kind = kindOf(formData.get("kind"));
  const file = formData.get("file");
  let text = String(formData.get("paste") ?? "");
  let fileName: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return { error: "That file is over 2 MB. Split it into smaller files." };
    text = await file.text();
    fileName = file.name.slice(0, 120);
  }
  if (!text.trim()) return { error: "Choose a CSV file, or paste the rows." };
  if (text.length > MAX_BYTES) return { error: "That's over 2 MB. Split it into smaller parts." };
  // Care-record columns are dropped before anything is read or held.
  const skippedCare = skippedCareColumns(parseCsv(text).headers);
  text = withoutCareColumns(text);
  // Files checked but never imported are deleted after a day.
  await prisma.importSession.deleteMany({ where: { agencyId: user.agencyId, status: "CHECKED", createdAt: { lt: new Date(Date.now() - 86_400_000) } } });

  const result = { ...(await plan(user.agencyId, kind, text)), skippedColumns: skippedCare };
  if (result.missingColumns.length) return { error: `Missing column${result.missingColumns.length === 1 ? "" : "s"}: ${result.missingColumns.join(", ")}`, plan: result };
  if (result.total > 5000) return { error: "That's over 5,000 rows. Split it into smaller files." };
  const session = await prisma.importSession.create({ data: { agencyId: user.agencyId, createdById: user.id, kind, fileName, payload: text, totalRows: result.total } });
  return { plan: result, sessionId: session.id };
}

/** Step 2: import what was checked. */
export async function runImport(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const session = await prisma.importSession.findFirst({ where: { id: String(formData.get("sessionId") ?? ""), agencyId: user.agencyId, status: "CHECKED" } });
  if (!session) redirect("/account/import?result=gone");
  let outcome;
  try {
    outcome = await apply(user.agencyId, session.kind as ImportKind, session.payload, { teamsFromVisits: formData.get("teams") === "yes" });
  } catch (error) {
    console.error("import failed", error);
    redirect("/account/import?result=failed");
  }
  await prisma.importSession.update({
    where: { id: session.id },
    data: { status: "IMPORTED", createdRows: outcome.created, skippedRows: outcome.skipped, completedAt: new Date(), payload: "" },
  });
  await recordAudit(user, { action: `import.${session.kind}`, summary: `Imported ${outcome.created} ${session.kind}${outcome.teamsAdded ? `, ${outcome.teamsAdded} team places` : ""}`, targetType: "ImportSession", targetId: session.id });
  for (const p of ["/workforce/directory", "/workforce/onboarding", "/workforce/teams", "/shifts/manage", "/shifts/open", "/watchboard"]) revalidatePath(p);
  redirect(`/account/import?result=done&kind=${session.kind}&created=${outcome.created}&skipped=${outcome.skipped}&teams=${outcome.teamsAdded ?? 0}`);
}
