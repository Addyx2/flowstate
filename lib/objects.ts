import { caseRef } from "./case-kinds";
import type { ObjectKind, ObjectRef } from "./object-kinds";
import { prisma } from "./db";
import { fmtRange, fullName } from "./format";

export * from "./object-kinds";

/** Objects (D66, D73) from the database, for the picker and Rounds. People, places and times only. */
const DAY = 86_400_000;

/** Up to 40 objects of one kind for the picker, filtered by a search. */
export async function listObjects(
  agencyId: string,
  kind: ObjectKind,
  q = "",
  now = new Date(),
): Promise<ObjectRef[]> {
  const term = q.trim();
  const has = (text: string) =>
    !term || text.toLowerCase().includes(term.toLowerCase());
  switch (kind) {
    case "shift": {
      const shifts = await prisma.shift.findMany({
        where: {
          agencyId,
          status: { not: "CANCELLED" },
          startAt: {
            gte: new Date(now.getTime() - DAY),
            lte: new Date(now.getTime() + 14 * DAY),
          },
        },
        include: { package: true, carer: true },
        orderBy: { startAt: "asc" },
        take: 200,
      });
      return shifts
        .map((s) => ({
          kind,
          id: s.id,
          label: `${s.package.name}, ${fmtRange(s.startAt, s.endAt)}`,
          hint: s.carer ? fullName(s.carer) : "Open",
        }))
        .filter((o) => has(`${o.label} ${o.hint}`))
        .slice(0, 40);
    }
    case "case": {
      const cases = await prisma.incident.findMany({
        where: { agencyId, stage: { not: "RESOLVED" } },
        orderBy: { occurredAt: "desc" },
        take: 100,
      });
      return cases
        .map((c) => ({
          kind,
          id: c.id,
          label: `${caseRef(c.number)} ${c.title}`,
          hint: c.stage.charAt(0) + c.stage.slice(1).toLowerCase(),
        }))
        .filter((o) => has(o.label))
        .slice(0, 40);
    }
    case "carer": {
      const carers = await prisma.carer.findMany({
        where: { agencyId, status: { not: "INACTIVE" } },
        orderBy: { firstName: "asc" },
        take: 300,
      });
      return carers
        .map((c) => ({
          kind,
          id: c.id,
          label: fullName(c),
          hint: c.status.charAt(0) + c.status.slice(1).toLowerCase(),
        }))
        .filter((o) => has(o.label))
        .slice(0, 40);
    }
    case "package": {
      const pkgs = await prisma.package.findMany({
        where: { agencyId, active: true },
        orderBy: { name: "asc" },
        take: 300,
      });
      return pkgs
        .map((p) => ({
          kind,
          id: p.id,
          label: p.name,
          hint: p.postcode ?? undefined,
        }))
        .filter((o) => has(`${o.label} ${o.hint ?? ""}`))
        .slice(0, 40);
    }
    case "rota": {
      const rotas = await prisma.rota.findMany({
        where: { agencyId, active: true },
        include: { package: true },
        take: 100,
      });
      return rotas
        .map((r) => ({ kind, id: r.id, label: `${r.package.name} rota` }))
        .filter((o) => has(o.label))
        .slice(0, 40);
    }
    case "request": {
      const reqs = await prisma.shiftRequest.findMany({
        where: { agencyId, status: "PENDING" },
        include: { carer: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      return reqs
        .map((r) => ({
          kind,
          id: r.id,
          label: `${fullName(r.carer)}: ${r.kind.toLowerCase().replace("_", " ")}`,
          hint: "Waiting",
        }))
        .filter((o) => has(o.label))
        .slice(0, 40);
    }
  }
}

/** One object's label, checked against the organisation. Null if it isn't there. */
export async function objectLabel(
  agencyId: string,
  kind: string,
  id: string,
): Promise<string | null> {
  switch (kind) {
    case "shift": {
      const s = await prisma.shift.findFirst({
        where: { id, agencyId },
        include: { package: true },
      });
      return s ? `${s.package.name}, ${fmtRange(s.startAt, s.endAt)}` : null;
    }
    case "case": {
      const c = await prisma.incident.findFirst({ where: { id, agencyId } });
      return c ? `${caseRef(c.number)} ${c.title}` : null;
    }
    case "carer": {
      const c = await prisma.carer.findFirst({ where: { id, agencyId } });
      return c ? fullName(c) : null;
    }
    case "package": {
      const p = await prisma.package.findFirst({ where: { id, agencyId } });
      return p?.name ?? null;
    }
    case "rota": {
      const r = await prisma.rota.findFirst({
        where: { id, agencyId },
        include: { package: true },
      });
      return r ? `${r.package.name} rota` : null;
    }
    case "request": {
      const r = await prisma.shiftRequest.findFirst({
        where: { id, agencyId },
        include: { carer: true },
      });
      return r ? `${fullName(r.carer)}'s request` : null;
    }
  }
  return null;
}
