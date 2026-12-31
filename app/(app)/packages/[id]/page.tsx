import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/ActionForm";
import {
  flaggedCount,
  ObjectTabs,
  QualifiersTab,
} from "@/components/QualifiersTab";
import { ShowAccess } from "@/components/ShowAccess";
import { Badge, Card, Details, Field, inputClass, Label, linkClass, Page, PageHeader, splitClass, Table, Td } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fundingFor } from "@/lib/funding";
import { hours } from "@/lib/invoices";
import { fmtRange, fullName } from "@/lib/format";
import { PREFERENCES } from "@/lib/gender";
import { LANGUAGES } from "@/lib/language";
import { membersOf } from "@/lib/package-members";
import {
  PACKAGE_TYPES,
  packageType,
  type MemberLabels,
} from "@/lib/package-types";

import {
  addMemberAction,
  addMemberContactAction,
  endMemberAction,
  removeMemberAction,
  setPackageKindAction,
  setPackageLanguageAction,
  setPackagePreferenceAction,
  updateMemberAction,
} from "../actions";

export const metadata = { title: "Package" };

const day = (d: Date | null) =>
  d
    ? d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

function PreferenceSelect({ value }: { value: string | null }) {
  return (
    <select
      name="preferredCarerGender"
      defaultValue={value ?? ""}
      className={inputClass}
      aria-label="Preferred carer gender"
    >
      <option value="">No preference</option>
      {PREFERENCES.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
    </select>
  );
}

function MemberFields({
  labels,
  member,
}: {
  labels: MemberLabels;
  member?: {
    name: string;
    room: string | null;
    unit: string | null;
    language: string | null;
    preferredCarerGender: string | null;
    startedOn: Date | null;
  };
}) {
  return (
    <>
      <Field label="Preferred name or initials">
        <input
          name="name"
          required
          maxLength={40}
          defaultValue={member?.name}
          placeholder="e.g. Mrs A."
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={labels.room}>
          <input
            name="room"
            maxLength={20}
            defaultValue={member?.room ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label={labels.unit}>
          <input
            name="unit"
            maxLength={40}
            defaultValue={member?.unit ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={labels.started}>
          <input
            name="startedOn"
            type="date"
            defaultValue={isoDay(member?.startedOn ?? null)}
            className={inputClass}
          />
        </Field>
        <Field label="Language, if not English">
          <input
            name="language"
            maxLength={30}
            defaultValue={member?.language ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Preferred carer gender">
        <PreferenceSelect value={member?.preferredCarerGender ?? null} />
      </Field>
    </>
  );
}

export default async function PackageDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; tab?: string }>;
}) {
  const user = await requireOffice();
  const { id } = await params;
  const pkg = await prisma.package.findFirst({
    where: { id, agencyId: user.agencyId },
    include: {
      team: {
        include: { carer: true },
        orderBy: [{ primary: "desc" }, { joinedAt: "asc" }],
      },
      keyPersons: { where: { memberId: null }, orderBy: { createdAt: "asc" } },
      rotas: { select: { id: true, name: true } },
      shifts: {
        where: {
          endAt: { gte: new Date() },
          status: { in: ["OPEN", "BOOKED", "SUPPLIED"] },
        },
        include: { carer: true },
        orderBy: { startAt: "asc" },
        take: 6,
      },
    },
  });
  if (!pkg) notFound();
  const funding = await fundingFor(user.agencyId, pkg.id);
  const type = packageType(pkg.kind);
  const labels = type.members;
  const members = labels ? await membersOf(pkg) : null;
  const sp = await searchParams;
  const editId = sp.edit;
  const editing = members?.current.find((m) => m.id === editId) ?? null;
  const object = { kind: "package", id: pkg.id } as const;
  const flagged = await flaggedCount(user.agencyId, object);

  const header = (
    <PageHeader
      eyebrow={`PACKAGES // ${type.label.toUpperCase()}`}
      title={pkg.name}
      intro={[
        type.label,
        pkg.address,
        pkg.postcode && !pkg.address?.includes(pkg.postcode)
          ? pkg.postcode
          : null,
        pkg.fundingBody,
      ]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          <Link href={`/workforce/teams/${pkg.id}`} className={linkClass}>
            Team and rapport →
          </Link>
          <Link href={`/shifts/manage?package=${pkg.id}`} className={linkClass}>
            Shifts →
          </Link>
        </>
      }
    />
  );
  if (sp.tab === "qualifiers") {
    return (
      <Page>
        {header}
        <ObjectTabs object={object} active="qualifiers" flagged={flagged} />
        <QualifiersTab agencyId={user.agencyId} object={object} />
      </Page>
    );
  }

  return (
    <Page>
      {header}
      <ObjectTabs object={object} active="overview" flagged={flagged} />

      <div className={splitClass}>
        <div className="space-y-4">
          {labels && members ? (
            <Card>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <Label>{labels.plural}</Label>
                <span className="text-body text-muted">
                  {members.current.length} here now
                </span>
              </div>
              <Table
                head={[
                  "Name",
                  labels.room,
                  labels.unit,
                  labels.started,
                  "Contacts",
                  "",
                ]}
                empty={`No ${labels.plural.toLowerCase()} yet.`}
              >
                {members.current.map((m) => (
                  <tr
                    key={m.id}
                    className={editing?.id === m.id ? "bg-hover" : undefined}
                  >
                    <Td>
                      <span className="text-ink">{m.name}</span>
                      {m.language ? (
                        <span className="block text-caption text-muted">
                          Speaks {m.language}
                        </span>
                      ) : null}
                      {m.preferredCarerGender ? (
                        <span className="block text-caption text-muted">
                          Prefers a {m.preferredCarerGender.toLowerCase()} carer
                        </span>
                      ) : null}
                    </Td>
                    <Td>{m.room ?? <span className="text-muted">—</span>}</Td>
                    <Td>{m.unit ?? <span className="text-muted">—</span>}</Td>
                    <Td>
                      {day(m.startedOn) ?? (
                        <span className="text-muted">—</span>
                      )}
                    </Td>
                    <Td>
                      {m.keyPersons.length ? (
                        m.keyPersons.map((k) => (
                          <span key={k.id} className="block text-body">
                            {k.name}
                            {k.relationship ? (
                              <span className="text-muted">
                                {" "}
                                ({k.relationship})
                              </span>
                            ) : null}
                            {k.phone ? (
                              <span className="text-muted"> · {k.phone}</span>
                            ) : null}
                          </span>
                        ))
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      <Link
                        href={`?edit=${m.id}`}
                        scroll={false}
                        className={`text-body ${editing?.id === m.id ? "text-ink" : "text-muted hover:text-ink"}`}
                      >
                        Edit
                      </Link>
                    </Td>
                  </tr>
                ))}
              </Table>
              {members.left.length ? (
                <div className="mt-4">
                  <Details
                    summary={`${labels.endedState} (${members.left.length})`}
                  >
                    <ul className="mt-2 divide-y divide-divider text-body">
                      {members.left.map((m) => (
                        <li
                          key={m.id}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <span>
                            {m.name}{" "}
                            <span className="text-muted">
                              · {labels.endedState.toLowerCase()}{" "}
                              {day(m.endedOn)}
                            </span>
                          </span>
                          <form action={endMemberAction}>
                            <input type="hidden" name="memberId" value={m.id} />
                            <input type="hidden" name="on" value="back" />
                            <button className="tap text-body text-muted hover:text-ink">
                              Back again
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  </Details>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <Label>Coming up</Label>
            {pkg.shifts.length === 0 ? (
              <p className="text-body text-muted">No shifts coming up.</p>
            ) : null}
            <ul className="divide-y divide-divider text-body">
              {pkg.shifts.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span>{fmtRange(s.startAt, s.endAt)}</span>
                  {s.status === "OPEN" ? (
                    <Badge tone="warn">OPEN</Badge>
                  ) : (
                    <span className="text-muted">
                      {s.carer ? fullName(s.carer) : "Agency worker"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {pkg.rotas.length ? (
              <p className="mt-3 text-body text-muted">
                Rotas: {pkg.rotas.map((r) => r.name).join(", ")} ·{" "}
                <Link href="/shifts/rotas" className={linkClass}>
                  open rotas
                </Link>
              </p>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          {labels && editing ? (
            <Card className="h-fit">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <p className="text-body text-accent">Edit {editing.name}</p>
                <Link
                  href="?"
                  scroll={false}
                  className="tap text-body text-muted hover:text-ink"
                >
                  Done
                </Link>
              </div>
              <div className="space-y-6">
                <ActionForm action={updateMemberAction} quiet submit="Save">
                  <input type="hidden" name="memberId" value={editing.id} />
                  <MemberFields labels={labels} member={editing} />
                </ActionForm>
                <ActionForm
                  action={addMemberContactAction}
                  submit="Add contact"
                  quiet
                >
                  <input type="hidden" name="memberId" value={editing.id} />
                  <p className="text-body text-muted">
                    Their contacts: family, next of kin
                  </p>
                  <Field label="Name">
                    <input
                      name="name"
                      required
                      maxLength={60}
                      className={inputClass}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Relationship">
                      <input
                        name="relationship"
                        maxLength={40}
                        placeholder="e.g. Daughter"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Phone">
                      <input
                        name="phone"
                        maxLength={30}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                </ActionForm>
                <div className="flex flex-wrap gap-4 border-t border-line pt-4 text-body">
                  <form action={endMemberAction}>
                    <input type="hidden" name="memberId" value={editing.id} />
                    <button className="tap text-muted hover:text-ink">
                      {labels.endedState} today
                    </button>
                  </form>
                  <form action={removeMemberAction}>
                    <input type="hidden" name="memberId" value={editing.id} />
                    <button className="tap text-muted hover:text-bad">
                      Remove (added by mistake)
                    </button>
                  </form>
                </div>
              </div>
            </Card>
          ) : labels ? (
            <Card className="h-fit">
              <p className="mb-3 text-body text-accent">
                Add a {labels.singular.toLowerCase()}
              </p>
              <ActionForm
                action={addMemberAction}
                submit={`Add ${labels.singular.toLowerCase()}`}
              >
                <input type="hidden" name="packageId" value={pkg.id} />
                <MemberFields labels={labels} />
              </ActionForm>
              <p className="mt-3 text-caption text-muted">
                Only what carers need to find and reach them. No health details,
                needs, conditions or medication: those stay in the{" "}
                {type.label.toLowerCase()}&rsquo;s own care records.
              </p>
            </Card>
          ) : null}

          <Card className="h-fit">
            <Label>Team</Label>
            {pkg.team.length === 0 ? (
              <p className="text-body text-muted">No one on the team yet.</p>
            ) : null}
            <ul className="space-y-1 text-body">
              {pkg.team.map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  {fullName(m.carer)}
                  {m.primary ? <Badge tone="info">PRIMARY</Badge> : null}
                </li>
              ))}
            </ul>
            <Link
              href={`/workforce/teams/${pkg.id}`}
              className={`${linkClass} mt-3 block text-body`}
            >
              Manage the team →
            </Link>
          </Card>

          <Card className="h-fit">
            <Label>Details</Label>
            <dl className="space-y-2 text-body">
              <div>
                <dt className="text-muted">Type</dt>
                <dd className="mt-1">
                  <ActionForm
                    action={setPackageKindAction}
                    submit="Change type"
                    quiet
                  >
                    <input type="hidden" name="packageId" value={pkg.id} />
                    <select
                      name="kind"
                      defaultValue={pkg.kind}
                      className={inputClass}
                      aria-label="Type"
                    >
                      {PACKAGE_TYPES.map((t) => (
                        <option key={t.kind} value={t.kind}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </ActionForm>
                </dd>
              </div>
              {!labels ? (
                <div>
                  <dt className="text-muted">Preferred carer gender</dt>
                  <dd className="mt-1">
                    <ActionForm
                      action={setPackagePreferenceAction}
                      submit="Save"
                      quiet
                    >
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <PreferenceSelect value={pkg.preferredCarerGender} />
                    </ActionForm>
                    <p className="mt-1 text-caption text-faint">
                      Suggestions and Pushbots only offer this Package&apos;s
                      visits to carers who match.
                    </p>
                  </dd>
                </div>
              ) : null}
              {!labels ? (
                <div>
                  <dt className="text-muted">Preferred language</dt>
                  <dd className="mt-1">
                    <ActionForm
                      action={setPackageLanguageAction}
                      submit="Save"
                      quiet
                    >
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <input
                        name="language"
                        list="languages"
                        maxLength={30}
                        defaultValue={pkg.language ?? ""}
                        placeholder="Only if they've asked for one"
                        aria-label="Preferred language"
                        className={inputClass}
                      />
                      <datalist id="languages">
                        {LANGUAGES.map((l) => (
                          <option key={l} value={l} />
                        ))}
                      </datalist>
                    </ActionForm>
                    <p className="mt-1 text-caption text-faint">
                      What they asked for. Never guess from a name, and don&apos;t
                      record ethnicity.
                    </p>
                  </dd>
                </div>
              ) : null}
              {funding.lines.length ? (
                <div>
                  <dt className="text-muted">Funding this week</dt>
                  {funding.lines.map((l) => (
                    <dd key={l.contractId} className="mt-1">
                      <span className="text-ink">{l.payer}</span>
                      <span className="text-muted"> · {l.service}</span>
                      <span
                        className={
                          l.state === "over"
                            ? "block text-caption text-bad"
                            : l.state === "under"
                              ? "block text-caption text-warn"
                              : "block text-caption text-faint"
                        }
                      >
                        {hours(l.deliveredMinutes)} done ·{" "}
                        {hours(l.plannedMinutes)} booked
                        {l.commissionedMinutes !== null
                          ? ` of ${hours(l.commissionedMinutes)} commissioned`
                          : " (no cap)"}
                      </span>
                    </dd>
                  ))}
                  {funding.unfundedVisits ? (
                    <dd className="mt-1 text-caption text-bad">
                      {funding.unfundedVisits} visit
                      {funding.unfundedVisits === 1 ? "" : "s"} this week beyond
                      what&apos;s commissioned, with no payer to cover{" "}
                      {funding.unfundedVisits === 1 ? "it" : "them"}.
                    </dd>
                  ) : null}
                  {user.role === "ADMIN" ? (
                    <dd className="mt-1">
                      <Link
                        href={`/office/payers?id=${funding.lines[0]!.payerId}`}
                        className="tap text-caption text-accent hover:underline"
                      >
                        Payers and contracts →
                      </Link>
                    </dd>
                  ) : null}
                </div>
              ) : pkg.hourlyRate ? (
                <div>
                  <dt className="text-muted">Hourly rate</dt>
                  <dd>£{Number(pkg.hourlyRate).toFixed(2)}</dd>
                </div>
              ) : null}
              {pkg.accessInstructions ? (
                <div>
                  <dt className="text-muted">Access (sensitive)</dt>
                  <dd>
                    <ShowAccess packageId={pkg.id} />
                  </dd>
                </div>
              ) : null}
              {pkg.keyPersons.length ? (
                <div>
                  <dt className="text-muted">Key persons</dt>
                  {pkg.keyPersons.map((k) => (
                    <dd key={k.id}>
                      {k.name}
                      {k.relationship ? (
                        <span className="text-muted"> ({k.relationship})</span>
                      ) : null}
                    </dd>
                  ))}
                </div>
              ) : null}
            </dl>
          </Card>
        </div>
      </div>
    </Page>
  );
}
