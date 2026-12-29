import { Card, cn, noticeClass, Page, PageHeader, splitClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ago } from "@/lib/format";
import type { ImportKind } from "@/lib/import";

import { ImportWizard } from "./Wizard";

export const metadata = { title: "Import" };
export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { carers: "Carers", packages: "Packages", visits: "Visits" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const initial: ImportKind = sp.kind === "packages" || sp.kind === "visits" ? sp.kind : "carers";
  const history = await prisma.importSession.findMany({ where: { agencyId: user.agencyId, status: "IMPORTED" }, orderBy: { completedAt: "desc" }, take: 8 });

  return (
    <Page>
      <PageHeader
        eyebrow="ACCOUNT // IMPORT"
        title="Import"
        intro="Bring carers, Packages and visits across from a spreadsheet or another system's export. You'll see what would happen before anything is saved, and nothing already here is overwritten."
      />

      {sp.result === "done" ? (
        <p className={cn(noticeClass.ok, "mb-6")}>
          Imported {sp.created} {LABEL[sp.kind ?? ""]?.toLowerCase() ?? "rows"}
          {sp.skipped && sp.skipped !== "0" ? `, skipped ${sp.skipped}` : ""}
          {sp.teams && sp.teams !== "0" ? `, and added ${sp.teams} team places` : ""}.
        </p>
      ) : null}
      {sp.result === "failed" ? <p className={cn(noticeClass.bad, "mb-6")}>The import failed and nothing was saved. Check the file and try again.</p> : null}
      {sp.result === "gone" ? <p className={cn(noticeClass.warn, "mb-6")}>That check has already been imported. Check the file again to import more.</p> : null}

      <div className={splitClass}>
        <Card>
          <ImportWizard initial={initial} />
        </Card>
        <Card className="h-fit">
          <p className="mb-3 text-callout font-medium">Recent imports</p>
          {history.length === 0 ? <p className="text-body text-muted">Nothing imported yet. A good order: carers, then Packages, then visits.</p> : null}
          <ul className="space-y-3 text-body">
            {history.map((h) => (
              <li key={h.id}>
                <span className="text-ink">{LABEL[h.kind] ?? h.kind}</span>
                {h.fileName ? <span className="text-muted"> · {h.fileName}</span> : null}
                <span className="block text-caption text-muted">
                  {h.createdRows} imported · {h.skippedRows} skipped · {ago(h.completedAt ?? h.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Page>
  );
}
