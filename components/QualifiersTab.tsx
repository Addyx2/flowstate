// Every Object — a carer, a Package (a service user, a care home), a shift —
// has a Qualifiers tab (D66): the four Aultrum Layers pointing out what
// matters for care quality there. Each says why; the coordinator decides.
import Link from "next/link";

import { LevelKey, RapportMark, ReadinessMark } from "@/components/Levels";
import { Badge, Card, Details, Label, linkClass, Tabs } from "@/components/ui";
import { prisma } from "@/lib/db";
import { fmtRange, fullName } from "@/lib/format";
import { bookedShiftScores, objectLayers, pairLevel, qualifiersHref, rapportPairs, type QualifierObject } from "@/lib/qualifiers";

/** Overview / Qualifiers tabs at the top of an Object's page. */
export function ObjectTabs({ object, active, flagged }: { object: QualifierObject; active: "overview" | "qualifiers"; flagged?: number }) {
  const qualifiers = qualifiersHref(object);
  const overview = qualifiers.replace("?tab=qualifiers", "");
  return <Tabs tabs={[{ href: overview, label: "Overview" }, { href: qualifiers, label: "Qualifiers", count: flagged }]} active={active === "qualifiers" ? qualifiers : overview} />;
}

/** How many Layer flags concern an Object, for the tab's count. */
export async function flaggedCount(agencyId: string, object: QualifierObject) {
  return (await objectLayers(agencyId, object)).reduce((n, l) => n + l.flags.length, 0);
}

const WHAT: Record<QualifierObject["kind"], { shifts: string; rapport: string }> = {
  carer: { shifts: "Their booked shifts, next two weeks", rapport: "Rapport with each Package they visit" },
  package: { shifts: "Booked visits here, next two weeks", rapport: "Rapport with each carer who visits" },
  shift: { shifts: "This shift", rapport: "This carer and this Package" },
};

export async function QualifiersTab({ agencyId, object }: { agencyId: string; object: QualifierObject }) {
  const shift = object.kind === "shift" ? await prisma.shift.findFirst({ where: { id: object.id, agencyId }, select: { carerId: true, packageId: true } }) : null;
  const pairFilter = object.kind === "carer" ? { carerId: object.id } : object.kind === "package" ? { packageId: object.id } : shift?.carerId ? { carerId: shift.carerId, packageId: shift.packageId } : null;
  const [layers, scored, pairs] = await Promise.all([
    objectLayers(agencyId, object),
    bookedShiftScores(agencyId, object.kind === "carer" ? { carerId: object.id } : object.kind === "package" ? { packageId: object.id } : { shiftIds: [object.id] }),
    pairFilter ? rapportPairs(agencyId, new Date(), pairFilter) : Promise.resolve([]),
  ]);
  const what = WHAT[object.kind];
  const rapportRows = pairs
    .filter((p) => object.kind === "shift" || p.onTeam || p.stats.visits > 0)
    .sort((a, b) => b.rapport.score - a.rapport.score)
    .map((p) => ({
      key: `${p.carerId}-${p.packageId}`,
      who: object.kind === "carer" ? p.packageName : object.kind === "package" ? p.carerName : `${p.carerName} · ${p.packageName}`,
      level: pairLevel(p),
      reasons: p.rapport.reasons,
    }));

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-[14px] text-muted">
        The Aultrum Layers point out what matters for care quality here: who is ready, who knows the person, whose checks and training are in date. Each says why; you decide.
        Qualifiers judge the work, never the person receiving care.
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <Label>Readiness</Label>
          <p className="mb-3 text-[13px] text-muted">{what.shifts}</p>
          {scored.length === 0 ? <p className="text-[14px] text-muted">{object.kind === "shift" ? "Readiness is shown once a carer is booked." : "Nothing booked in the next two weeks."}</p> : null}
          <ul className="divide-y divide-divider">
            {scored.map((s) => (
              <li key={s.shift.id} className="py-2.5 text-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Link href={qualifiersHref({ kind: "shift", id: s.shift.id })} className={linkClass}>
                      {fmtRange(s.shift.startAt, s.shift.endAt)}
                    </Link>
                    <span className="text-muted"> · {object.kind === "carer" ? s.shift.package.name : fullName(s.shift.carer!)}</span>
                  </span>
                  <ReadinessMark level={s.level} size={object.kind === "shift" ? "md" : "sm"} />
                </div>
                {s.reasons.length || s.good.length ? <p className="mt-0.5 text-[13px] text-muted">{[...s.reasons, ...s.good].join(" · ")}</p> : null}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <Label>Rapport</Label>
          <p className="mb-3 text-[13px] text-muted">{what.rapport}</p>
          {rapportRows.length === 0 ? <p className="text-[14px] text-muted">No visits together yet.</p> : null}
          <ul className="divide-y divide-divider">
            {rapportRows.map((r) => (
              <li key={r.key} className="py-2.5 text-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-ink">{r.who}</span>
                  <RapportMark level={r.level} size={object.kind === "shift" ? "md" : "sm"} />
                </div>
                {r.reasons.length ? <p className="mt-0.5 text-[13px] text-muted">{r.reasons.slice(0, 4).join(" · ")}</p> : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {layers.map((l) => (
          <section key={l.id} className="rounded-2xl border border-line bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-medium text-ink">{l.name}</h3>
                <p className="mt-1 text-[12px] leading-snug text-muted">{l.measures}</p>
              </div>
              <Badge tone={l.flags.some((f) => f.severity === "block") ? "bad" : l.flags.length ? "warn" : "ok"}>{l.flags.length ? `${l.flags.length} to look at` : "Clear"}</Badge>
            </div>
            {l.flags.length ? (
              <ul className="mt-3 space-y-2.5">
                {l.flags.map((f) => (
                  <li key={f.id} className="border-t border-divider pt-2.5 text-[13px]">
                    <p className="flex items-center gap-2 text-ink">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${f.severity === "block" ? "bg-bad" : "bg-warn"}`} />
                      {f.subject}
                      {f.severity === "block" ? <Badge tone="bad">Blocks</Badge> : null}
                    </p>
                    <p className="mt-0.5 pl-3.5 text-muted">{f.reason}</p>
                    <p className="pl-3.5 text-faint">{f.action}</p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>

      <Details summary="What the levels mean">
        <LevelKey />
      </Details>
    </div>
  );
}
