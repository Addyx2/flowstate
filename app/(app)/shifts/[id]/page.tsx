import Link from "next/link";
import { notFound } from "next/navigation";

import { RapportMark, ReadinessMark } from "@/components/Levels";
import {
  flaggedCount,
  ObjectTabs,
  QualifiersTab,
} from "@/components/QualifiersTab";
import {
  Badge,
  Card,
  Label,
  linkClass,
  Page,
  PageHeader,
} from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtRange, fullName } from "@/lib/format";
import { packageHref, packageLabel } from "@/lib/package-types";
import { bookedShiftScores, pairLevel, rapportPairs } from "@/lib/qualifiers";
import { suggestCarers } from "@/lib/shifts";

export const metadata = { title: "Shift" };
export const dynamic = "force-dynamic";

const STATUS_LABEL = {
  OPEN: "Open",
  BOOKED: "Booked",
  SUPPLIED: "Agency worker",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
} as const;
const STATUS_TONE = {
  OPEN: "warn",
  BOOKED: "info",
  SUPPLIED: "info",
  COMPLETED: "ok",
  CANCELLED: "muted",
} as const;

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-[14px]">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** A shift is an Object (D66): its details, and a Qualifiers tab. */
export default async function ShiftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireOffice();
  const { id } = await params;
  const { tab } = await searchParams;
  const shift = await prisma.shift.findFirst({
    where: { id, agencyId: user.agencyId },
    include: { package: true, carer: true, jobRole: true },
  });
  if (!shift) notFound();

  const object = { kind: "shift", id: shift.id } as const;
  const flagged = await flaggedCount(user.agencyId, object);
  const header = (
    <PageHeader
      eyebrow="SHIFTS // SHIFT"
      title={`${shift.package.name}, ${fmtRange(shift.startAt, shift.endAt)}`}
      intro={[
        packageLabel(shift.package.kind),
        shift.jobRole?.name,
        shift.carer ? fullName(shift.carer) : "Nobody booked yet",
      ]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          <Link href={`/cases/new?shift=${shift.id}`} className={linkClass}>
            Report a case
          </Link>
          <Link
            href={`/shifts/manage?package=${shift.packageId}`}
            className={linkClass}
          >
            All shifts here →
          </Link>
        </>
      }
    />
  );

  if (tab === "qualifiers") {
    return (
      <Page>
        {header}
        <ObjectTabs object={object} active="qualifiers" flagged={flagged} />
        <QualifiersTab agencyId={user.agencyId} object={object} />
      </Page>
    );
  }

  const [[scored], suggestions, [pair]] = await Promise.all([
    shift.status === "BOOKED"
      ? bookedShiftScores(user.agencyId, { shiftIds: [shift.id] })
      : Promise.resolve([]),
    shift.status === "OPEN"
      ? suggestCarers(user.agencyId, shift.id)
      : Promise.resolve([]),
    shift.carerId && shift.status !== "BOOKED"
      ? rapportPairs(user.agencyId, new Date(), {
          carerId: shift.carerId,
          packageId: shift.packageId,
        })
      : Promise.resolve([]),
  ]);

  return (
    <Page>
      {header}
      <ObjectTabs object={object} active="overview" flagged={flagged} />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <Label>Details</Label>
          <dl className="divide-y divide-divider">
            <Fact label="Status">
              <Badge tone={STATUS_TONE[shift.status]} raw>
                {STATUS_LABEL[shift.status]}
              </Badge>
            </Fact>
            <Fact label="Package">
              <Link href={packageHref(shift.package)} className={linkClass}>
                {shift.package.name}
              </Link>
            </Fact>
            <Fact label="Carer">
              {shift.carer ? (
                <Link
                  href={`/workforce/directory/${shift.carer.id}`}
                  className={linkClass}
                >
                  {fullName(shift.carer)}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            {shift.jobRole ? (
              <Fact label="Role">{shift.jobRole.name}</Fact>
            ) : null}
            <Fact label="Checked in">
              {shift.checkInAt
                ? shift.checkInAt.toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Europe/London",
                  })
                : "—"}
            </Fact>
            <Fact label="Checked out">
              {shift.checkOutAt
                ? shift.checkOutAt.toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Europe/London",
                  })
                : "—"}
            </Fact>
          </dl>
        </Card>

        <Card>
          <Label>Qualifiers at a glance</Label>
          {scored ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-muted">Readiness</span>
                <ReadinessMark level={scored.level} size="md" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-muted">Rapport</span>
                <RapportMark level={scored.rapport} size="md" />
              </div>
              {scored.reasons.length ? (
                <p className="text-[13px] text-muted">
                  {scored.reasons.join(" · ")}
                </p>
              ) : null}
            </div>
          ) : suggestions.length ? (
            <ul className="space-y-2 text-[14px]">
              {suggestions
                .filter((s) => !s.blockers.length)
                .slice(0, 4)
                .map((s) => (
                  <li
                    key={s.carerId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>{s.name}</span>
                    <RapportMark level={s.rapport} />
                  </li>
                ))}
              <li>
                <Link
                  href="/shifts/open"
                  className={`${linkClass} text-[13px]`}
                >
                  Book from Open shifts →
                </Link>
              </li>
            </ul>
          ) : shift.carerId ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-muted">Rapport</span>
                <RapportMark level={pairLevel(pair)} size="md" />
              </div>
              <p className="text-[13px] text-muted">
                Readiness is worked out for coming booked shifts.
              </p>
            </div>
          ) : (
            <p className="text-[14px] text-muted">
              Readiness and Rapport show once a carer is booked.
            </p>
          )}
        </Card>
      </div>
    </Page>
  );
}
