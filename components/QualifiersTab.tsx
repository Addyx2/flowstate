// Every Object — a carer, a Package (a service user, a care home), a shift —
// has a Qualifiers tab (D66, D68): quiet commentary from the four Aultrum
// Layers on what needs doing. Each point says why; the coordinator decides.
import Link from "next/link";

import { LevelKey, RapportMark, ReadinessMark } from "@/components/Levels";
import { Card, cn, Tabs } from "@/components/ui";
import { prisma } from "@/lib/db";
import { fmtRange, fullName } from "@/lib/format";
import { lookAhead, type Improvement } from "@/lib/look-ahead";
import {
  bookedShiftScores,
  LAYERS,
  objectLayers,
  pairLevel,
  qualifiersHref,
  rapportPairs,
  READINESS_LIGHT,
  type Flag,
  type Layer,
  type LayerId,
  type QualifierObject,
  type ScoredShift,
} from "@/lib/qualifiers";

/** Overview / Qualifiers tabs at the top of an Object's page. */
export function ObjectTabs({
  object,
  active,
  flagged,
}: {
  object: QualifierObject;
  active: "overview" | "qualifiers";
  flagged?: number;
}) {
  const qualifiers = qualifiersHref(object);
  const overview = qualifiers.replace("?tab=qualifiers", "");
  return (
    <Tabs
      tabs={[
        { href: overview, label: "Overview" },
        { href: qualifiers, label: "Qualifiers", count: flagged || undefined },
      ]}
      active={active === "qualifiers" ? qualifiers : overview}
    />
  );
}

/** How many things to fix or check on an Object, for the tab's count. */
export async function flaggedCount(agencyId: string, object: QualifierObject) {
  const [layers, scored, ahead] = await Promise.all([
    objectLayers(agencyId, object),
    bookedShiftScores(agencyId, shiftFilter(object)),
    aheadFor(agencyId, object),
  ]);
  return pointsFor(object, layers, scored, ahead).length;
}

/** The Efficiency library builds on the Layers: what could be better for a Package (D98). */
const aheadFor = async (agencyId: string, object: QualifierObject) =>
  object.kind === "package"
    ? lookAhead(agencyId, { packageId: object.id })
    : [];

const shiftFilter = (object: QualifierObject) =>
  object.kind === "carer"
    ? { carerId: object.id }
    : object.kind === "package"
      ? { packageId: object.id }
      : { shiftIds: [object.id] };

const DOT = { green: "bg-ok", orange: "bg-warn", red: "bg-bad" } as const;
const LAYER_NAME = Object.fromEntries(
  LAYERS.map((l) => [l.id, l.name]),
) as Record<LayerId, string>;

interface Point {
  key: string;
  severity: "fix" | "check";
  layer: string;
  what: string;
  why: string;
  action?: { label: string; href: string };
}

/** The one thing to do about a flag, as a link. */
function actionFor(layer: LayerId, f: Flag): Point["action"] {
  if ((layer === "compliance" || layer === "competence") && f.carerId)
    return {
      label: layer === "compliance" ? "Record check" : "Record training",
      href: `/workforce/directory/${f.carerId}`,
    };
  if (layer === "rapport" && f.packageId)
    return { label: "See the team", href: `/workforce/teams/${f.packageId}` };
  if (f.shiftIds?.length === 1)
    return { label: "Open shift", href: `/shifts/${f.shiftIds[0]}` };
  return undefined;
}

/** Points to act on: Layer flags, then any coming shift that isn't green. */
function pointsFor(
  object: QualifierObject,
  layers: Layer[],
  scored: ScoredShift[],
  ahead: Improvement[],
): Point[] {
  // A shift's own readiness row stands in for the Shift Readiness flags.
  const points: Point[] = [];
  for (const l of layers) {
    if (l.id === "readiness") continue;
    for (const f of l.flags)
      points.push({
        key: f.id,
        severity: f.severity === "block" ? "fix" : "check",
        layer:
          object.kind === "carer" && f.carerId === object.id && !f.packageId
            ? ""
            : l.name,
        what:
          object.kind === "carer" && f.carerId === object.id && !f.packageId
            ? l.name
            : f.subject,
        why: f.reason,
        action: actionFor(l.id, f),
      });
  }
  // Shifts that aren't green, grouped when the same carer has the same reasons.
  const groups = new Map<
    string,
    { first: ScoredShift; count: number; red: boolean }
  >();
  for (const x of scored) {
    const light = READINESS_LIGHT[x.level];
    if (light === "green" || x.level === "Blocked") continue;
    const key = `${x.shift.carerId}:${x.shift.packageId}:${x.reasons.join("|")}`;
    const g = groups.get(key) ?? { first: x, count: 0, red: false };
    g.count++;
    g.red ||= light === "red";
    groups.set(key, g);
  }
  for (const [key, g] of groups) {
    const x = g.first;
    const who =
      object.kind === "carer" ? x.shift.package.name : fullName(x.shift.carer!);
    const when = fmtRange(x.shift.startAt, x.shift.endAt);
    points.push({
      key: `shift-${key}`,
      severity: g.red ? "fix" : "check",
      layer: LAYER_NAME.readiness,
      what:
        object.kind === "shift"
          ? "This shift"
          : g.count > 1
            ? `${g.count} shifts from ${when} · ${who}`
            : `${when} · ${who}`,
      why: x.reasons.join(" · "),
      action:
        object.kind === "shift"
          ? undefined
          : {
              label: g.count > 1 ? "Open first" : "Open shift",
              href: `/shifts/${x.shift.id}`,
            },
    });
  }
  for (const i of ahead)
    points.push({
      key: i.key,
      severity: "check",
      layer: i.name,
      what: i.title,
      why: i.why,
      action:
        object.kind === "package" && i.href === `/packages/${object.id}`
          ? undefined
          : { label: "Look", href: i.href },
    });
  points.sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "fix" ? -1 : 1,
  );
  return points;
}

export async function QualifiersTab({
  agencyId,
  object,
}: {
  agencyId: string;
  object: QualifierObject;
}) {
  const shift =
    object.kind === "shift"
      ? await prisma.shift.findFirst({
          where: { id: object.id, agencyId },
          select: { carerId: true, packageId: true },
        })
      : null;
  const pairFilter =
    object.kind === "carer"
      ? { carerId: object.id }
      : object.kind === "package"
        ? { packageId: object.id }
        : shift?.carerId
          ? { carerId: shift.carerId, packageId: shift.packageId }
          : null;
  const [layers, scored, pairs, ahead] = await Promise.all([
    objectLayers(agencyId, object),
    bookedShiftScores(agencyId, shiftFilter(object)),
    pairFilter
      ? rapportPairs(agencyId, new Date(), pairFilter)
      : Promise.resolve([]),
    aheadFor(agencyId, object),
  ]);

  const points = pointsFor(object, layers, scored, ahead);
  const fix = points.filter((p) => p.severity === "fix").length;
  const check = points.length - fix;

  const rapport = pairs
    .filter((p) => object.kind === "shift" || p.onTeam || p.stats.visits > 0)
    .sort((a, b) => b.rapport.score - a.rapport.score)
    .map((p) => ({
      key: `${p.carerId}-${p.packageId}`,
      who:
        object.kind === "carer"
          ? p.packageName
          : object.kind === "package"
            ? p.carerName
            : null,
      level: pairLevel(p),
      why: p.rapport.reasons.slice(0, 3).join(" · "),
    }));
  const clear = layers
    .filter((l) =>
      l.id === "readiness"
        ? scored.every((s) => READINESS_LIGHT[s.level] === "green")
        : !l.flags.length &&
          (l.id !== "rapport" || !rapport.some((r) => r.level === "Lacking")),
    )
    .map((l) => l.name);
  const one = object.kind === "shift" ? scored[0] : undefined;

  const summary = fix
    ? `${fix} to fix${check ? `, ${check} to check` : ""}`
    : check
      ? `${check} to check`
      : object.kind === "shift"
        ? "Nothing to watch"
        : "All clear for the next two weeks";

  return (
    <Card className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-3 text-callout text-ink">
          <span
            className={cn(
              "h-2.5 w-2.5 rounded-full",
              fix ? DOT.red : check ? DOT.orange : DOT.green,
            )}
            aria-hidden
          />
          {summary}
        </p>
        {one ? (
          <span className="flex items-center gap-4">
            <ReadinessMark level={one.level} />
            <RapportMark level={one.rapport} />
          </span>
        ) : object.kind === "shift" && rapport[0] ? (
          <RapportMark level={rapport[0].level} />
        ) : null}
      </div>

      {object.kind !== "shift" && scored.length ? (
        <div className="mt-4">
          <div
            role="group"
            className="-mx-1 flex flex-wrap"
            aria-label="Readiness of coming shifts"
          >
            {scored.map((s) => (
              <Link
                key={s.shift.id}
                href={`/shifts/${s.shift.id}`}
                title={`${fmtRange(s.shift.startAt, s.shift.endAt)} · ${object.kind === "carer" ? s.shift.package.name : fullName(s.shift.carer!)} · ${s.level}${s.reasons.length ? ` — ${s.reasons.join(" · ")}` : ""}`}
                className="flex size-6 items-center justify-center transition hover:scale-125"
              >
                <span
                  className={cn("size-3 rounded-full", DOT[READINESS_LIGHT[s.level]])}
                />
                <span className="sr-only">{`${fmtRange(s.shift.startAt, s.shift.endAt)}, ${s.level}`}</span>
              </Link>
            ))}
          </div>
          <p className="mt-2 text-caption text-faint">
            {scored.length} coming shift{scored.length === 1 ? "" : "s"}, next
            two weeks
          </p>
        </div>
      ) : null}

      {points.length ? (
        <ul className="mt-4 divide-y divide-divider border-t border-divider">
          {points.map((p) => (
            <li
              key={p.key}
              className="flex items-start gap-3 py-3 text-body"
            >
              <span
                className={cn(
                  "mt-2 h-1.5 w-1.5 shrink-0 rounded-full",
                  p.severity === "fix" ? DOT.red : DOT.orange,
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-ink">
                  {p.what}
                  {p.layer ? (
                    <span className="text-faint"> · {p.layer}</span>
                  ) : null}
                </p>
                <p className="text-muted">{p.why}</p>
              </div>
              {p.action ? (
                <Link
                  href={p.action.href}
                  className="tap shrink-0 text-accent hover:underline"
                >
                  {p.action.label}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {rapport.length && object.kind !== "shift" ? (
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-divider pt-3 text-body">
          {rapport.slice(0, 8).map((r) => (
            <span
              key={r.key}
              className="flex items-center gap-2"
              title={r.why || undefined}
            >
              <span className="text-muted">{r.who}</span>
              <RapportMark level={r.level} />
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3 border-t border-divider pt-3 text-caption text-faint">
        <span>
          {clear.length
            ? `Clear: ${clear.join(", ")}`
            : "Qualifiers judge the work, never the person receiving care."}
        </span>
        <details className="group open:basis-full">
          <summary className="tap cursor-pointer list-none text-accent">
            What the levels mean
          </summary>
          <div className="mt-3 text-left">
            <LevelKey />
          </div>
        </details>
      </div>
    </Card>
  );
}
