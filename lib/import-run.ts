// Checking and importing a spreadsheet against an organisation's data.
// `plan` decides what would happen without writing; `apply` writes it in one
// transaction. Existing records are never overwritten: matches are skipped.
import { prisma } from "./db";
import { fullName } from "./format";
import { geocodePostcodes } from "./geo";
import { packageLabel } from "./package-types";
import {
  carerKey,
  readImport,
  type CarerDraft,
  type ImportIssue,
  type ImportKind,
  type PackageDraft,
  type VisitDraft,
} from "./import";

export interface ImportPlan {
  kind: ImportKind;
  total: number;
  toCreate: number;
  alreadyHere: number;
  issues: ImportIssue[];
  skippedColumns: string[];
  missingColumns: string[];
  /** Visits only. */
  unknownPackages?: string[];
  openVisits?: number;
  pastVisits?: number;
  sample: string[];
}

interface Context {
  packages: Map<string, { id: string; name: string }>;
  carers: Map<string, { id: string; name: string }>;
  roles: Map<string, string>;
}

async function context(agencyId: string): Promise<Context> {
  const [packages, carers, roles] = await Promise.all([
    prisma.package.findMany({
      where: { agencyId },
      select: { id: true, name: true },
    }),
    prisma.carer.findMany({
      where: { agencyId },
      select: { id: true, firstName: true, lastName: true, email: true },
    }),
    prisma.jobRole.findMany({
      where: { agencyId },
      select: { id: true, name: true },
    }),
  ]);
  const carerMap = new Map<string, { id: string; name: string }>();
  for (const c of carers) {
    const v = { id: c.id, name: fullName(c) };
    carerMap.set(carerKey(fullName(c)), v);
    if (c.email) carerMap.set(carerKey(c.email), v);
  }
  return {
    packages: new Map(packages.map((p) => [p.name.trim().toLowerCase(), p])),
    carers: carerMap,
    roles: new Map(roles.map((r) => [r.name.toLowerCase(), r.id])),
  };
}

const carerExists = (ctx: Context, c: CarerDraft) =>
  (c.email && ctx.carers.has(carerKey(c.email))) ||
  ctx.carers.has(carerKey(`${c.firstName} ${c.lastName}`));

async function duplicateVisits(
  agencyId: string,
  visits: { packageId: string; startAt: Date; endAt: Date }[],
) {
  if (!visits.length) return new Set<string>();
  const from = new Date(Math.min(...visits.map((v) => v.startAt.getTime())));
  const to = new Date(Math.max(...visits.map((v) => v.endAt.getTime())));
  const existing = await prisma.shift.findMany({
    where: {
      agencyId,
      packageId: { in: [...new Set(visits.map((v) => v.packageId))] },
      startAt: { gte: from },
      endAt: { lte: to },
      status: { not: "CANCELLED" },
    },
    select: { packageId: true, startAt: true, endAt: true },
  });
  return new Set(
    existing.map(
      (s) => `${s.packageId}|${s.startAt.getTime()}|${s.endAt.getTime()}`,
    ),
  );
}

export async function plan(
  agencyId: string,
  kind: ImportKind,
  text: string,
  now = new Date(),
): Promise<ImportPlan> {
  const read = readImport(kind, text);
  const ctx = await context(agencyId);
  const base = {
    kind,
    total: read.total,
    issues: read.issues,
    skippedColumns: read.skippedColumns,
    missingColumns: read.missingColumns,
  };

  if (kind === "carers") {
    const rows = read.rows as CarerDraft[];
    const fresh = rows.filter((c) => !carerExists(ctx, c));
    return {
      ...base,
      toCreate: fresh.length,
      alreadyHere: rows.length - fresh.length,
      sample: fresh
        .slice(0, 5)
        .map(
          (c) =>
            `${c.firstName} ${c.lastName}${c.jobTitle ? ` · ${c.jobTitle}` : ""}`,
        ),
    };
  }
  if (kind === "packages") {
    const rows = read.rows as PackageDraft[];
    const fresh = rows.filter((p) => !ctx.packages.has(p.name.toLowerCase()));
    return {
      ...base,
      toCreate: fresh.length,
      alreadyHere: rows.length - fresh.length,
      sample: fresh
        .slice(0, 5)
        .map(
          (p) =>
            `${p.name} · ${packageLabel(p.kind).toLowerCase()}${p.postcode ? ` · ${p.postcode}` : ""}`,
        ),
    };
  }

  const rows = read.rows as VisitDraft[];
  const unknown = new Set<string>();
  const matched: (VisitDraft & { packageId: string })[] = [];
  for (const v of rows) {
    const pkg = ctx.packages.get(v.packageName.toLowerCase());
    if (pkg) matched.push({ ...v, packageId: pkg.id });
    else unknown.add(v.packageName);
  }
  const dupes = await duplicateVisits(agencyId, matched);
  const fresh = matched.filter(
    (v) =>
      !dupes.has(`${v.packageId}|${v.startAt.getTime()}|${v.endAt.getTime()}`),
  );
  const usable = fresh.filter(
    (v) => v.endAt > now || (v.carer && ctx.carers.has(carerKey(v.carer))),
  );
  return {
    ...base,
    toCreate: usable.length,
    alreadyHere: matched.length - fresh.length,
    unknownPackages: [...unknown].slice(0, 20),
    openVisits: usable.filter(
      (v) => v.endAt > now && !(v.carer && ctx.carers.has(carerKey(v.carer))),
    ).length,
    pastVisits: usable.filter((v) => v.endAt <= now).length,
    sample: usable
      .slice(0, 5)
      .map(
        (v) =>
          `${v.packageName} · ${v.startAt.toLocaleDateString("en-GB")} ${v.startAt.toTimeString().slice(0, 5)}${v.carer ? ` · ${v.carer}` : " · open"}`,
      ),
  };
}

export interface ApplyResult {
  created: number;
  skipped: number;
  teamsAdded?: number;
}

export async function apply(
  agencyId: string,
  kind: ImportKind,
  text: string,
  opts: { teamsFromVisits?: boolean } = {},
  now = new Date(),
): Promise<ApplyResult> {
  const read = readImport(kind, text);
  const ctx = await context(agencyId);

  if (kind === "carers") {
    const fresh = (read.rows as CarerDraft[]).filter(
      (c) => !carerExists(ctx, c),
    );
    const coords = await geocodePostcodes(
      fresh.map((c) => c.postcode ?? "").filter(Boolean),
    );
    await prisma.$transaction(async (tx) => {
      for (const c of fresh) {
        const at = c.postcode
          ? coords.get(c.postcode.replace(/\s+/g, ""))
          : undefined;
        const carer = await tx.carer.create({
          data: {
            agencyId,
            firstName: c.firstName,
            lastName: c.lastName,
            email: c.email,
            phone: c.phone,
            jobTitle: c.jobTitle,
            postcode: c.postcode,
            lat: at?.lat,
            lng: at?.lng,
            status: "ONBOARDING",
          },
        });
        const checks = [
          c.dbsExpiry
            ? {
                kind: "DBS" as const,
                name: "Enhanced DBS",
                expiresAt: c.dbsExpiry,
              }
            : null,
          c.rightToWorkExpiry
            ? {
                kind: "RIGHT_TO_WORK" as const,
                name: "Right to work",
                expiresAt: c.rightToWorkExpiry,
              }
            : null,
        ].filter((x): x is NonNullable<typeof x> => !!x);
        if (checks.length)
          await tx.check.createMany({
            data: checks.map((k) => ({ ...k, carerId: carer.id })),
          });
      }
    });
    return {
      created: fresh.length,
      skipped: read.rows.length - fresh.length + read.issues.length,
    };
  }

  if (kind === "packages") {
    const fresh = (read.rows as PackageDraft[]).filter(
      (p) => !ctx.packages.has(p.name.toLowerCase()),
    );
    const coords = await geocodePostcodes(
      fresh.map((p) => p.postcode ?? "").filter(Boolean),
    );
    await prisma.$transaction(async (tx) => {
      for (const p of fresh) {
        const at = p.postcode
          ? coords.get(p.postcode.replace(/\s+/g, ""))
          : undefined;
        const pkg = await tx.package.create({
          data: {
            agencyId,
            kind: p.kind,
            name: p.name,
            address: p.address,
            postcode: p.postcode,
            fundingBody: p.fundingBody,
            hourlyRate: p.hourlyRate,
            accessInstructions: p.accessInstructions,
            lat: at?.lat,
            lng: at?.lng,
          },
        });
        if (p.keyPerson)
          await tx.keyPerson.create({
            data: { ...p.keyPerson, packageId: pkg.id },
          });
      }
    });
    return {
      created: fresh.length,
      skipped: read.rows.length - fresh.length + read.issues.length,
    };
  }

  // Visits.
  const rows = read.rows as VisitDraft[];
  const matched = rows.flatMap((v) => {
    const pkg = ctx.packages.get(v.packageName.toLowerCase());
    return pkg
      ? [
          {
            ...v,
            packageId: pkg.id,
            carerId: v.carer
              ? (ctx.carers.get(carerKey(v.carer))?.id ?? null)
              : null,
          },
        ]
      : [];
  });
  const dupes = await duplicateVisits(agencyId, matched);
  const fresh = matched.filter(
    (v) =>
      !dupes.has(
        `${v.packageId}|${v.startAt.getTime()}|${v.endAt.getTime()}`,
      ) &&
      (v.endAt > now || v.carerId),
  );
  const teams = new Set<string>();
  await prisma.$transaction(async (tx) => {
    await tx.shift.createMany({
      data: fresh.map((v) => ({
        agencyId,
        packageId: v.packageId,
        carerId: v.carerId,
        jobRoleId: v.role
          ? (ctx.roles.get(v.role.toLowerCase()) ?? null)
          : null,
        startAt: v.startAt,
        endAt: v.endAt,
        // Past visits from another system arrive as done; future ones booked or open.
        status:
          v.endAt <= now
            ? ("COMPLETED" as const)
            : v.carerId
              ? ("BOOKED" as const)
              : ("OPEN" as const),
      })),
    });
    // Visit history is a Rapport signal (continuity), recorded as it would have been.
    const past = fresh.filter((v) => v.endAt <= now && v.carerId);
    if (past.length)
      await tx.signal.createMany({
        data: past.map((v) => ({
          agencyId,
          kind: "SHIFT_COMPLETED" as const,
          carerId: v.carerId!,
          packageId: v.packageId,
          at: v.endAt,
        })),
      });
    if (opts.teamsFromVisits) {
      for (const v of fresh)
        if (v.carerId) teams.add(`${v.packageId}|${v.carerId}`);
      if (teams.size) {
        await tx.teamMember.createMany({
          data: [...teams].map((t) => {
            const [packageId, carerId] = t.split("|") as [string, string];
            return { packageId, carerId };
          }),
          skipDuplicates: true,
        });
      }
    }
  });
  return {
    created: fresh.length,
    skipped: rows.length - fresh.length + read.issues.length,
    teamsAdded: teams.size,
  };
}
