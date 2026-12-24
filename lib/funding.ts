// Payers and contracts (D75): who pays for each Package, on what rate card,
// and invoices drafted per contract per billing cycle. Contact and billing
// details only, never care or health details (scope.md).
import { recordAudit } from "./audit";
import { prisma } from "./db";
import { agencyBankHolidays } from "./integrations/bank-holidays";
import { billableMinutes, nextNumber } from "./invoices";
import {
  allocate,
  CYCLES,
  isCycle,
  PAYER_KINDS,
  PAYMENT_METHODS,
  priceVisit,
  SEND_BY,
  weekStart,
  type Cycle,
} from "./rates";

export * from "./rates";

type Actor = { id: string; agencyId: string; email: string };
type Saved = { ok: true; id: string } | { ok: false; error: string };

const clean = (v: unknown, max: number) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

export interface PayerInput {
  name: string;
  kind: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  sendBy?: string;
  paymentMethod?: string;
  reference?: string | null;
  paymentDays?: number;
}

export async function savePayer(
  actor: Actor,
  input: PayerInput,
  id?: string,
): Promise<Saved> {
  const name = clean(input.name, 120);
  if (!name || name.length < 2) return { ok: false, error: "Name the payer." };
  if (!(input.kind in PAYER_KINDS))
    return { ok: false, error: "Choose who they are." };
  const email = clean(input.email, 200);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return { ok: false, error: "That email doesn't look right." };
  const sendBy =
    input.sendBy && input.sendBy in SEND_BY ? input.sendBy : "EMAIL";
  if (sendBy === "EMAIL" && !email)
    return { ok: false, error: "Add an email, or send invoices by post." };
  const address = clean(input.address, 400);
  if (sendBy === "POST" && !address)
    return { ok: false, error: "Add an address to post invoices to." };
  const days = Math.round(Number(input.paymentDays ?? 30));
  if (!Number.isFinite(days) || days < 0 || days > 120)
    return { ok: false, error: "Payment terms are 0 to 120 days." };
  const data = {
    name,
    kind: input.kind,
    contactName: clean(input.contactName, 120),
    email,
    phone: clean(input.phone, 40),
    address,
    sendBy,
    paymentMethod:
      input.paymentMethod && input.paymentMethod in PAYMENT_METHODS
        ? input.paymentMethod
        : "BACS",
    reference: clean(input.reference, 80),
    paymentDays: days,
  };
  if (id) {
    const own = await prisma.payer.findFirst({
      where: { id, agencyId: actor.agencyId },
    });
    if (!own) return { ok: false, error: "Payer not found." };
    await prisma.payer.update({ where: { id }, data });
    await recordAudit(actor, {
      action: "payer.update",
      summary: `Updated payer ${name}`,
      targetType: "Payer",
      targetId: id,
    });
    return { ok: true, id };
  }
  const payer = await prisma.payer.create({
    data: { ...data, agencyId: actor.agencyId },
  });
  await recordAudit(actor, {
    action: "payer.create",
    summary: `Added payer ${name} (${PAYER_KINDS[input.kind as keyof typeof PAYER_KINDS]})`,
    targetType: "Payer",
    targetId: payer.id,
  });
  return { ok: true, id: payer.id };
}

export interface RateCardInput {
  name: string;
  weekdayPence: number | null;
  weekendPence?: number | null;
  bankHolidayPence?: number | null;
  minMinutes?: number;
  roundTo?: number;
  visitFeePence?: number | null;
}

export async function saveRateCard(
  actor: Actor,
  input: RateCardInput,
  id?: string,
): Promise<Saved> {
  const name = clean(input.name, 80);
  if (!name || name.length < 2)
    return { ok: false, error: "Name the rate card." };
  const money = [
    input.weekdayPence,
    input.weekendPence,
    input.bankHolidayPence,
    input.visitFeePence,
  ];
  if (
    money.some(
      (p) => p !== null && p !== undefined && (Number.isNaN(p) || p < 0),
    )
  )
    return { ok: false, error: "Rates are amounts like 23.50." };
  if (!input.weekdayPence)
    return { ok: false, error: "Set the weekday hourly rate." };
  const minMinutes = Math.round(Number(input.minMinutes ?? 0));
  const roundTo = Math.round(Number(input.roundTo ?? 1));
  if (!(minMinutes >= 0 && minMinutes <= 240))
    return { ok: false, error: "The minimum is 0 to 240 minutes." };
  if (![1, 5, 15, 30, 60].includes(roundTo))
    return { ok: false, error: "Round to 1, 5, 15, 30 or 60 minutes." };
  const data = {
    name,
    weekdayPence: input.weekdayPence,
    weekendPence: input.weekendPence ?? null,
    bankHolidayPence: input.bankHolidayPence ?? null,
    minMinutes,
    roundTo,
    visitFeePence: input.visitFeePence ?? 0,
  };
  if (id) {
    const own = await prisma.rateCard.findFirst({
      where: { id, agencyId: actor.agencyId },
    });
    if (!own) return { ok: false, error: "Rate card not found." };
    await prisma.rateCard.update({ where: { id }, data });
    await recordAudit(actor, {
      action: "ratecard.update",
      summary: `Updated rate card ${name}`,
      targetType: "RateCard",
      targetId: id,
    });
    return { ok: true, id };
  }
  const card = await prisma.rateCard.create({
    data: { ...data, agencyId: actor.agencyId },
  });
  await recordAudit(actor, {
    action: "ratecard.create",
    summary: `Added rate card ${name}`,
    targetType: "RateCard",
    targetId: card.id,
  });
  return { ok: true, id: card.id };
}

export interface ContractInput {
  payerId: string;
  packageId: string;
  rateCardId: string;
  service: string;
  reference?: string | null;
  cycle: string;
  weeklyHours?: number | null;
  priority?: number;
  startsOn: Date;
  endsOn?: Date | null;
}

export async function saveContract(
  actor: Actor,
  input: ContractInput,
): Promise<Saved> {
  const [payer, pkg, card] = await Promise.all([
    prisma.payer.findFirst({
      where: { id: input.payerId, agencyId: actor.agencyId },
    }),
    prisma.package.findFirst({
      where: { id: input.packageId, agencyId: actor.agencyId },
    }),
    prisma.rateCard.findFirst({
      where: { id: input.rateCardId, agencyId: actor.agencyId },
    }),
  ]);
  if (!payer || !pkg || !card)
    return {
      ok: false,
      error: "Choose a payer, Package and rate card from the lists.",
    };
  const service = clean(input.service, 80);
  if (!service)
    return {
      ok: false,
      error: "Say what the contract covers, e.g. Personal care.",
    };
  if (!isCycle(input.cycle))
    return { ok: false, error: "Choose how often to invoice." };
  const hours = input.weeklyHours ?? null;
  if (hours !== null && !(hours > 0 && hours <= 168))
    return {
      ok: false,
      error: "Weekly hours are between 0 and 168, or leave blank for no cap.",
    };
  if (input.endsOn && input.endsOn < input.startsOn)
    return { ok: false, error: "It can't end before it starts." };
  const contract = await prisma.contract.create({
    data: {
      agencyId: actor.agencyId,
      payerId: payer.id,
      packageId: pkg.id,
      rateCardId: card.id,
      service,
      reference: clean(input.reference, 80),
      cycle: input.cycle,
      weeklyHours: hours,
      priority: Math.max(1, Math.min(9, Math.round(input.priority ?? 1))),
      startsOn: input.startsOn,
      endsOn: input.endsOn ?? null,
    },
  });
  await recordAudit(actor, {
    action: "contract.create",
    summary: `${payer.name} funds ${pkg.name}: ${service}${hours ? `, ${hours}h a week` : ""} on ${card.name}, invoiced ${CYCLES[input.cycle].toLowerCase()}`,
    targetType: "Contract",
    targetId: contract.id,
  });
  return { ok: true, id: contract.id };
}

export async function endContract(
  actor: Actor,
  id: string,
  endsOn: Date,
): Promise<boolean> {
  const c = await prisma.contract.findFirst({
    where: { id, agencyId: actor.agencyId },
    include: { payer: true, package: true },
  });
  if (!c || endsOn < c.startsOn) return false;
  await prisma.contract.update({ where: { id }, data: { endsOn } });
  await recordAudit(actor, {
    action: "contract.end",
    summary: `Ended ${c.payer.name}'s contract for ${c.package.name} on ${endsOn.toISOString().slice(0, 10)}`,
    targetType: "Contract",
    targetId: id,
  });
  return true;
}

const weeklyMinutes = (h: { toString(): string } | null) =>
  h === null ? null : Math.round(Number(h.toString()) * 60);

/** Who pays for each completed visit of a Package in a period (whole weeks around it, so caps are fair). */
export async function allocatePackage(
  agencyId: string,
  packageId: string,
  from: Date,
  to: Date,
) {
  const weekFrom = weekStart(from);
  const weekTo = new Date(
    weekStart(new Date(to.getTime() - 1)).getTime() + 8 * 86_400_000,
  );
  const [contracts, visits] = await Promise.all([
    prisma.contract.findMany({
      where: { agencyId, packageId },
      include: { payer: true, rateCard: true },
    }),
    prisma.shift.findMany({
      where: {
        agencyId,
        packageId,
        status: "COMPLETED",
        startAt: { gte: weekFrom, lt: weekTo },
      },
      include: {
        invoiceLines: {
          where: { invoice: { status: { not: "VOID" } } },
          include: { invoice: { select: { contractId: true } } },
        },
      },
      orderBy: { startAt: "asc" },
    }),
  ]);
  const who = allocate(
    visits.map((v) => ({
      id: v.id,
      startAt: v.startAt,
      minutes: billableMinutes(v),
      contractId: v.invoiceLines[0]?.invoice.contractId ?? null,
    })),
    contracts.map((c) => ({
      id: c.id,
      priority: c.priority,
      weeklyMinutes: weeklyMinutes(c.weeklyHours),
      startsOn: c.startsOn,
      endsOn: c.endsOn,
    })),
  );
  const inPeriod = visits.filter((v) => v.startAt >= from && v.startAt < to);
  return {
    contracts,
    visits: inPeriod.map((v) => ({
      visit: v,
      invoiced: v.invoiceLines.length > 0,
      contract: contracts.find((c) => c.id === who.get(v.id)) ?? null,
    })),
  };
}

export interface ContractRun {
  created: {
    id: string;
    number: string;
    payer: string;
    packageName: string;
    totalPence: number;
  }[];
  unfunded: { packageName: string; visits: number }[];
}

/** Draft one invoice per contract on this cycle, for its visits in the period not yet invoiced. */
export async function generateContractInvoices(
  agencyId: string,
  cycle: Cycle,
  from: Date,
  to: Date,
  userId: string | null,
): Promise<ContractRun> {
  const packages = await prisma.package.findMany({
    where: {
      agencyId,
      contracts: {
        some: {
          startsOn: { lt: to },
          OR: [{ endsOn: null }, { endsOn: { gte: from } }],
        },
      },
    },
    orderBy: { name: "asc" },
  });
  const run: ContractRun = { created: [], unfunded: [] };
  const holidays = new Set((await agencyBankHolidays(agencyId)).days.keys());
  for (const pkg of packages) {
    const { visits } = await allocatePackage(agencyId, pkg.id, from, to);
    const open = visits.filter((v) => !v.invoiced);
    const loose = open.filter((v) => !v.contract).length;
    if (loose) run.unfunded.push({ packageName: pkg.name, visits: loose });
    const byContract = new Map<string, typeof open>();
    for (const v of open)
      if (v.contract && v.contract.cycle === cycle)
        byContract.set(v.contract.id, [
          ...(byContract.get(v.contract.id) ?? []),
          v,
        ]);
    for (const list of byContract.values()) {
      const c = list[0]!.contract!;
      const lines = list.map(({ visit }) => {
        const p = priceVisit(c.rateCard, visit, holidays);
        return {
          shiftId: visit.id,
          startAt: visit.startAt,
          endAt: visit.endAt,
          minutes: p.minutes,
          ratePence: p.ratePence,
          tier: p.tier,
          feePence: p.feePence,
          amountPence: p.amountPence,
        };
      });
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const inv = await prisma.invoice.create({
            data: {
              agencyId,
              number: await nextNumber(agencyId, from),
              packageId: pkg.id,
              payerId: c.payerId,
              contractId: c.id,
              reference:
                [c.payer.reference, c.reference].filter(Boolean).join(" · ") ||
                null,
              billTo: c.payer.name,
              periodStart: from,
              periodEnd: to,
              minutes: lines.reduce((n, l) => n + l.minutes, 0),
              totalPence: lines.reduce((n, l) => n + l.amountPence, 0),
              createdById: userId,
              lines: { create: lines },
            },
          });
          run.created.push({
            id: inv.id,
            number: inv.number,
            payer: c.payer.name,
            packageName: pkg.name,
            totalPence: inv.totalPence,
          });
          break;
        } catch (error) {
          if ((error as { code?: string }).code !== "P2002" || attempt === 4)
            throw error;
        }
      }
    }
  }
  return run;
}

export interface FundingLine {
  contractId: string;
  payer: string;
  payerId: string;
  service: string;
  rateCard: string;
  cycle: string;
  reference: string | null;
  commissionedMinutes: number | null;
  deliveredMinutes: number;
  plannedMinutes: number;
  state: "ok" | "over" | "under";
}

/** This week, per contract running now: hours commissioned, delivered (completed) and planned (booked or done). */
export async function fundingFor(
  agencyId: string,
  packageId: string,
  now = new Date(),
): Promise<{ lines: FundingLine[]; unfundedVisits: number }> {
  const from = weekStart(now);
  const to = new Date(from.getTime() + 7 * 86_400_000 + 3_600_000); // the clock change never cuts a week short
  const [contracts, shifts] = await Promise.all([
    prisma.contract.findMany({
      where: {
        agencyId,
        packageId,
        startsOn: { lte: now },
        OR: [{ endsOn: null }, { endsOn: { gte: from } }],
      },
      include: { payer: true, rateCard: true },
      orderBy: { priority: "asc" },
    }),
    prisma.shift.findMany({
      where: {
        agencyId,
        packageId,
        status: { in: ["COMPLETED", "BOOKED", "OPEN"] },
        startAt: { gte: from, lt: to },
      },
      orderBy: { startAt: "asc" },
    }),
  ]);
  const fc = contracts.map((c) => ({
    id: c.id,
    priority: c.priority,
    weeklyMinutes: weeklyMinutes(c.weeklyHours),
    startsOn: c.startsOn,
    endsOn: c.endsOn,
  }));
  const who = allocate(
    shifts.map((s) => ({
      id: s.id,
      startAt: s.startAt,
      minutes: billableMinutes(s),
    })),
    fc,
  );
  const lines = contracts.map((c): FundingLine => {
    const mine = shifts.filter((s) => who.get(s.id) === c.id);
    const delivered = mine
      .filter((s) => s.status === "COMPLETED")
      .reduce((n, s) => n + billableMinutes(s), 0);
    const planned = mine.reduce((n, s) => n + billableMinutes(s), 0);
    const cap = weeklyMinutes(c.weeklyHours);
    return {
      contractId: c.id,
      payer: c.payer.name,
      payerId: c.payerId,
      service: c.service,
      rateCard: c.rateCard.name,
      cycle: CYCLES[c.cycle as Cycle] ?? c.cycle,
      reference: c.reference,
      commissionedMinutes: cap,
      deliveredMinutes: delivered,
      plannedMinutes: planned,
      state: cap === null ? "ok" : planned < cap - 30 ? "under" : "ok",
    };
  });
  const unfundedVisits = contracts.length
    ? shifts.filter((s) => who.get(s.id) === null).length
    : 0;
  if (unfundedVisits)
    for (const l of lines) if (l.commissionedMinutes !== null) l.state = "over";
  return { lines, unfundedVisits };
}
