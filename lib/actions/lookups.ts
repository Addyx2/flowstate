// Everything Assist can look up. Look-ups run at once and change nothing; each
// one reads only the organisation of whoever is asking.
import { z } from "zod";

import { caseForAssociate, openCasesForAssociate } from "../cases";
import { planAway, planOpen } from "../cover";
import { prisma } from "../db";
import { efficiency, FIELDS } from "../efficiency";
import { fmtRange, fullName } from "../format";
import { fundingFor } from "../funding";
import { caseFactors } from "../investigate";
import { determinantsFor, JOBS } from "../jobs";
import { lookAhead } from "../look-ahead";
import { teamNotes } from "../memory";
import { computeLayers, pairLevel, rapportPairs } from "../qualifiers";
import { comingUp, historyFor } from "../rounds";
import { suggestCarers } from "../shifts";
import { londonDayRange } from "../time";
import { day, id, type Lookup } from "./action";

export const LOOKUPS: Record<string, Lookup> = {
  today_overview: {
    description: "Today's visits, late and missed visits, open shifts in the next 7 days and waiting requests.",
    input: z.object({}),
  },
  list_open_shifts: {
    description: "Open (uncovered) shifts in the next 14 days, with their ids.",
    input: z.object({}),
  },
  suggest_carers: {
    description: "Ranked carers for one open shift, with reasons and anything blocking them.",
    input: z.object({ shiftId: id }),
  },
  find: {
    description: "Find carers and Packages (care receivers or care homes) whose name matches. Returns ids.",
    input: z.object({ name: z.string().min(1).max(60) }),
  },
  carer_shifts: {
    description: "A carer's shifts from 7 days ago to 14 days ahead.",
    input: z.object({ carerId: id }),
  },
  list_requests: {
    description: "Requests from carers waiting for a decision (shifts, swaps, time off), with ids.",
    input: z.object({}),
  },
  qualifiers: {
    description: "What the four Aultrum Layers (Competence, Compliance, Shift Readiness, Rapport) have flagged, with reasons.",
    input: z.object({}),
  },
  rapport: {
    description: "Rapport for a Package's team or a carer's pairings, as a level (Best pals, Strong, Steady, Lacking, New) with the reasons behind it.",
    input: z.object({ packageId: id.optional(), carerId: id.optional() }),
  },
  list_rotas: {
    description: "The rotas, with ids and their Packages.",
    input: z.object({}),
  },
  list_cases: {
    description: "Open Cases (incidents to follow through: attendance, medication, safeguarding, complaints and more), with ids, stage, owner and steps done.",
    input: z.object({}),
  },
  get_case: {
    description: "One Case in full: what happened, who and where, its steps (with ids) and timeline. Holds no clinical detail; that lives in the provider's care-records system.",
    input: z.object({ caseId: id }),
  },
  list_rounds: {
    description: "The coordinator's Rounds: what Associate has done for them lately (changes they confirmed, routine runs, close watches that came true, tasks done), and what's coming up (open tasks, routines, active watches), with the object each is about.",
    input: z.object({}),
  },
  plan_cover: {
    description:
      "Works out a whole cover plan without changing anything. With carerId, from and to (YYYY-MM-DD, UK days): every visit that carer has, and who could take each. Without them: shifts nobody is booked on in the next 2 days. Then propose it with propose_cover_shifts.",
    input: z.object({ carerId: id.optional(), from: day.optional(), to: day.optional() }),
  },
  quality_factors: {
    description:
      "What shapes the quality of care, for any job, from the Efficiency library. Returns what to weigh for that job and what the records show. With caseId: what may have played a part in a Case. With packageId: what could be better there. With neither: what could be better anywhere, and the last 4 weeks against the 4 before.",
    input: z.object({
      job: z
        .string()
        .max(40)
        .optional()
        .describe(`The kind of job: ${Object.keys(JOBS).join(", ")}, or any other word`),
      caseId: id.optional(),
      packageId: id.optional(),
    }),
  },
  team_memory: {
    description: "What the office has asked Persona to remember, with each noteId.",
    input: z.object({}),
  },
  checks_expiring: {
    description: "Active carers whose DBS, right to work or training has expired or expires in the next 60 days.",
    input: z.object({}),
  },
  supply_requests: {
    description: "Agency cover: shifts from today that supply agencies were asked about, and where each stands.",
    input: z.object({}),
  },
  package_funding: {
    description: "Who pays for care this week (D75): for one Package (packageId) or every Package with a payer, each contract's payer, service, rate card and hours commissioned, done and booked, and any visits beyond what's commissioned that no payer covers. Money and hours only.",
    input: z.object({ packageId: id.optional() }),
  },
};

/** Runs one look-up for one organisation. */
export async function runLookup(
  name: string,
  input: Record<string, unknown>,
  agencyId: string,
  userId?: string,
): Promise<unknown> {
  const now = new Date();
  switch (name) {
    case "plan_cover":
      if (!input.carerId) return planOpen(agencyId, 2, now);
      if (!input.from || !input.to) return { error: "Give the days from and to" };
      return (
        (await planAway(agencyId, String(input.carerId), String(input.from), String(input.to), now)) ?? {
          error: "Check the carer and dates: up to a month at a time",
        }
      );
    case "quality_factors": {
      const caseId = input.caseId ? String(input.caseId) : null;
      const packageId = input.packageId ? String(input.packageId) : undefined;
      const weigh = determinantsFor(caseId ? "case" : input.job ? String(input.job) : undefined).map((d) => ({ name: d.name, means: d.means, careful: d.limits }));
      if (caseId) return { weigh, found: await caseFactors(agencyId, caseId), note: "part means it may have played a part, ask means a person should find out. None of it shows a cause." };
      const [found, measured] = await Promise.all([lookAhead(agencyId, { packageId, now }), packageId ? null : efficiency(agencyId, now)]);
      return {
        weigh,
        couldBeBetter: found.map((f) => ({ about: f.name, what: f.title, why: f.why })),
        ...(measured
          ? {
              lastFourWeeks: FIELDS.map((f) => {
                const r = measured.readings.find((x) => x.id === f.id)!;
                return { measure: f.measures, percent: r.now ?? "not enough to say yet", fourWeeksBefore: r.before ?? "not enough to say", outOf: r.of };
              }),
            }
          : {}),
      };
    }
    case "team_memory":
      return (await teamNotes(agencyId)).map((n) => ({ noteId: n.id, about: n.package?.name ?? null, text: n.text, from: n.byName }));
    case "checks_expiring":
      return (
        await prisma.check.findMany({
          where: { carer: { agencyId, status: "ACTIVE" }, expiresAt: { lte: new Date(now.getTime() + 60 * 86_400_000) } },
          include: { carer: true },
          orderBy: { expiresAt: "asc" },
          take: 40,
        })
      ).map((c) => ({ carer: fullName(c.carer), carerId: c.carerId, check: c.name, expires: c.expiresAt!.toISOString().slice(0, 10), expired: c.expiresAt! < now }));
    case "supply_requests":
      return (
        await prisma.supplyRequest.findMany({
          where: { agencyId, shift: { endAt: { gte: now } } },
          include: { shift: { include: { package: true } }, supplyAgency: true },
          orderBy: { shift: { startAt: "asc" } },
          take: 40,
        })
      ).map((r) => ({ shift: `${fmtRange(r.shift.startAt, r.shift.endAt)} at ${r.shift.package.name}`, agency: r.supplyAgency.name, status: r.status }));
    case "today_overview": {
      const { from: start, to: end } = londonDayRange(now);
      const visits = await prisma.shift.findMany({
        where: {
          agencyId,
          startAt: { gte: start, lt: end },
          status: { in: ["BOOKED", "COMPLETED"] },
        },
        include: { package: true, carer: true },
        orderBy: { startAt: "asc" },
      });
      return {
        visits: visits.map((s) => ({
          when: fmtRange(s.startAt, s.endAt),
          package: s.package.name,
          carer: s.carer ? fullName(s.carer) : null,
          checkIn: s.checkInAt
            ? `${Math.round((s.checkInAt.getTime() - s.startAt.getTime()) / 60_000)} min after start`
            : s.startAt.getTime() + 15 * 60_000 < now.getTime()
              ? "NOT CHECKED IN"
              : "not yet",
        })),
        openNext7Days: await prisma.shift.count({
          where: {
            agencyId,
            status: "OPEN",
            startAt: {
              gte: now,
              lte: new Date(now.getTime() + 7 * 86_400_000),
            },
          },
        }),
        requestsWaiting: await prisma.shiftRequest.count({
          where: { agencyId, status: "PENDING" },
        }),
      };
    }
    case "package_funding": {
      const pkgs = await prisma.package.findMany({
        where: {
          agencyId,
          ...(input.packageId
            ? { id: String(input.packageId) }
            : { active: true, contracts: { some: {} } }),
        },
        select: { id: true, name: true },
        take: 40,
      });
      return Promise.all(
        pkgs.map(async (p) => {
          const f = await fundingFor(agencyId, p.id, now);
          return {
            packageId: p.id,
            package: p.name,
            unfundedVisitsThisWeek: f.unfundedVisits,
            contracts: f.lines.map((l) => ({
              payer: l.payer,
              service: l.service,
              rateCard: l.rateCard,
              invoiced: l.cycle,
              reference: l.reference,
              commissionedHours:
                l.commissionedMinutes === null
                  ? "no cap"
                  : l.commissionedMinutes / 60,
              doneHours: l.deliveredMinutes / 60,
              bookedHours: l.plannedMinutes / 60,
            })),
          };
        }),
      );
    }
    case "list_rounds": {
      if (!userId) return {};
      const [done, next] = await Promise.all([
        historyFor({ id: userId }, { take: 25 }),
        comingUp({ id: userId, agencyId }),
      ]);
      return {
        done: done.map((e) => ({
          kind: e.kind,
          title: e.title,
          at: e.at.toISOString(),
          ok: e.ok,
          about: e.object?.label ?? null,
        })),
        comingUp: next
          .filter((r) => r.state !== "done")
          .map((r) => ({
            type: r.type,
            title: r.title,
            state: r.state,
            detail: r.detail,
            about: r.object?.label ?? null,
          })),
      };
    }
    case "list_cases":
      return openCasesForAssociate(agencyId);
    case "get_case":
      return (
        (await caseForAssociate(agencyId, String(input.caseId))) ?? {
          error: "No such case",
        }
      );
    case "list_open_shifts":
      return (
        await prisma.shift.findMany({
          where: {
            agencyId,
            status: "OPEN",
            startAt: {
              gte: now,
              lte: new Date(now.getTime() + 14 * 86_400_000),
            },
          },
          include: { package: true, jobRole: true },
          orderBy: { startAt: "asc" },
          take: 40,
        })
      ).map((s) => ({
        shiftId: s.id,
        when: fmtRange(s.startAt, s.endAt),
        package: s.package.name,
        role: s.jobRole?.name ?? null,
      }));
    case "suggest_carers":
      return (await suggestCarers(agencyId, String(input.shiftId), now)).slice(
        0,
        8,
      );
    case "find": {
      const q = String(input.name);
      const [carers, packages] = await Promise.all([
        prisma.carer.findMany({
          where: {
            agencyId,
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
            ],
          },
          take: 10,
        }),
        prisma.package.findMany({
          where: { agencyId, name: { contains: q, mode: "insensitive" } },
          take: 10,
        }),
      ]);
      return {
        carers: carers.map((c) => ({
          carerId: c.id,
          name: fullName(c),
          status: c.status,
        })),
        packages: packages.map((p) => ({
          packageId: p.id,
          name: p.name,
          kind: p.kind,
        })),
      };
    }
    case "carer_shifts":
      return (
        await prisma.shift.findMany({
          where: {
            agencyId,
            carerId: String(input.carerId),
            startAt: {
              gte: new Date(now.getTime() - 7 * 86_400_000),
              lte: new Date(now.getTime() + 14 * 86_400_000),
            },
          },
          include: { package: true },
          orderBy: { startAt: "asc" },
        })
      ).map((s) => ({
        shiftId: s.id,
        when: fmtRange(s.startAt, s.endAt),
        package: s.package.name,
        status: s.status,
      }));
    case "list_requests":
      return (
        await prisma.shiftRequest.findMany({
          where: { agencyId, status: "PENDING" },
          include: { carer: true, shift: { include: { package: true } } },
        })
      ).map((r) => ({
        requestId: r.id,
        carer: fullName(r.carer),
        kind: r.kind,
        shift: r.shift
          ? `${fmtRange(r.shift.startAt, r.shift.endAt)} at ${r.shift.package.name}`
          : null,
        dates:
          r.startAt && r.endAt
            ? `${r.startAt.toDateString()} to ${r.endAt.toDateString()}`
            : null,
        note: r.note,
      }));
    case "qualifiers":
      return (await computeLayers(agencyId, now)).map((l) => ({
        layer: l.name,
        flagged: l.flags.length,
        flags: l.flags.slice(0, 10).map((f) => ({
          who: f.subject,
          why: f.reason,
          severity: f.severity,
        })),
      }));
    case "rapport":
      return (
        await rapportPairs(agencyId, now, {
          packageId: input.packageId as string | undefined,
          carerId: input.carerId as string | undefined,
        })
      )
        .slice(0, 20)
        .map((p) => ({
          carer: p.carerName,
          package: p.packageName,
          onTeam: p.onTeam,
          rapport: pairLevel(p),
          because: p.rapport.reasons,
        }));
    case "list_rotas":
      return (
        await prisma.rota.findMany({
          where: { agencyId, active: true },
          include: { package: true },
        })
      ).map((r) => ({ rotaId: r.id, name: r.name, package: r.package.name }));
  }
  throw new Error(`Unknown tool ${name}`);
}

