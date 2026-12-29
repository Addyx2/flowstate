// The decision log, on the demo database (DATABASE_URL), in an organisation of its own.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { runAction, type Actor } from "./actions";
import { prisma } from "./db";
import { optionsKept, outcomeOf, whyAsk } from "./decisions";
import { bookShift, decideRequest, generateFromRota, type Suggestion } from "./shifts";

const skip = !process.env.DATABASE_URL;
let me: Actor;
let pkg = "";
const carers: string[] = [];
const HOUR = 3_600_000;
let slot = 0;

/** An open shift, each on a day of its own so nothing clashes. */
const open = () => {
  const startAt = new Date(Date.now() + (3 + 3 * slot++) * 24 * HOUR);
  return prisma.shift.create({ data: { agencyId: me.agencyId, packageId: pkg, startAt, endAt: new Date(+startAt + HOUR) } });
};
const log = (shiftId: string) => prisma.decision.findMany({ where: { shiftId }, include: { options: true }, orderBy: { createdAt: "asc" } });

before(async () => {
  if (skip) return;
  const a = await prisma.agency.create({
    data: {
      name: "Decision test",
      packages: { create: { kind: "CARE_RECEIVER", name: "Pkg" } },
      users: { create: { email: `decide-${Date.now()}@test.invalid`, name: "Test", role: "COORDINATOR" } },
    },
    include: { packages: true, users: true },
  });
  me = a.users[0]!;
  pkg = a.packages[0]!.id;
  for (const firstName of ["Ann", "Ben", "Cat"]) {
    const c = await prisma.carer.create({
      data: {
        agencyId: a.id,
        firstName,
        lastName: "T",
        status: "ACTIVE",
        checks: firstName === "Cat" ? undefined : { create: (["DBS", "RIGHT_TO_WORK"] as const).map((kind) => ({ kind, name: kind, expiresAt: new Date("2031-01-01") })) },
      },
    });
    carers.push(c.id);
  }
  // Ann is on the team, so she is suggested first.
  await prisma.teamMember.create({ data: { packageId: pkg, carerId: carers[0]! } });
});
after(async () => {
  if (me) await prisma.agency.deleteMany({ where: { id: me.agencyId } });
  await prisma.$disconnect();
});

const s = (carerId: string, blocked = false): Suggestion => ({ carerId, name: carerId, score: 1, reasons: [], blockers: blocked ? ["no"] : [], rapport: "new" as Suggestion["rapport"] });

test("keeps the first five who were clear, and whoever was chosen", () => {
  const all = ["a", "b", "c", "d", "e", "f", "g"].map((x) => s(x));
  const far = optionsKept([...all, s("x", true)], "g");
  assert.deepEqual([far.rank, far.clearCount, far.options.map((o) => o.carerId).join("")], [7, 7, "abcdeg"]);
  const flagged = optionsKept([...all, s("x", true)], "x");
  assert.deepEqual([flagged.rank, flagged.options.at(-1)], [null, { carerId: "x", rank: null, score: 1, rapport: "new", reasons: [], blockers: ["no"] }]);
});

test("how it went comes from the shift", () => {
  const at = (mins: number) => new Date(Date.UTC(2026, 0, 1, 9, mins));
  const d = (shift: object, endedHow: string | null = null) => ({ endedHow, shift: { status: "BOOKED", startAt: at(0), endAt: at(60), checkInAt: null, ...shift } });
  assert.equal(outcomeOf(d({}), at(30)), "COMING_UP");
  assert.equal(outcomeOf(d({}), at(61)), "NO_CHECK_IN");
  assert.equal(outcomeOf(d({ checkInAt: at(10) }), at(61)), "ON_TIME");
  assert.equal(outcomeOf(d({ checkInAt: at(11) }), at(61)), "LATE");
  assert.equal(outcomeOf(d({ status: "COMPLETED" }), at(61)), "DONE");
  assert.equal(outcomeOf(d({ status: "CANCELLED" }, "CARER_CANCELLED"), at(61)), "CARER_CANCELLED");
});

test("choosing someone else is logged, asked about once, and answered from the list", { skip }, async () => {
  const shift = await open();
  const since = new Date();
  assert.ok((await runAction("book_shift", { shiftId: shift.id, carerId: carers[1] }, { user: me, via: "form" })).ok);
  const [d] = await log(shift.id);
  assert.deepEqual([d!.rank, d!.clearCount, d!.via, d!.endedHow], [2, 2, "form", null]);
  assert.deepEqual(d!.options.map((o) => o.carerId).sort(), [carers[0], carers[1]].sort());
  const ask = await whyAsk(me.agencyId, shift.id, since);
  assert.deepEqual(ask, { id: d!.id, chosen: "Ben T", first: "Ann T" });
  assert.equal((await runAction("say_why", { decisionId: d!.id, reason: "she is unwell" }, { user: me, via: "form" })).ok, false);
  assert.ok((await runAction("say_why", { decisionId: d!.id, reason: "ASKED_FOR" }, { user: me, via: "form" })).ok);
  assert.equal(await whyAsk(me.agencyId, shift.id, since), undefined);
  // Someone in another organisation can't touch it.
  assert.equal((await runAction("say_why", { decisionId: d!.id, reason: "OTHER" }, { user: { ...me, agencyId: "elsewhere" }, via: "form" })).ok, false);
});

test("the first suggestion isn't questioned, and booking them again logs nothing new", { skip }, async () => {
  const shift = await open();
  const since = new Date();
  await bookShift(me.agencyId, shift.id, carers[0]!, { via: "assist" });
  await bookShift(me.agencyId, shift.id, carers[0]!);
  const rows = await log(shift.id);
  assert.deepEqual(rows.map((r) => [r.rank, r.via]), [[1, "assist"]]);
  assert.equal(await whyAsk(me.agencyId, shift.id, since), undefined);
});

test("handing over, moving, coming off and cancelling end the right decision", { skip }, async () => {
  const ctx = { user: me, via: "form" as const };
  const shift = await open();
  await runAction("book_shift", { shiftId: shift.id, carerId: carers[0] }, ctx);
  await runAction("book_shift", { shiftId: shift.id, carerId: carers[1] }, ctx);
  const day = new Date(+shift.startAt + 24 * HOUR).toISOString().slice(0, 10);
  // New times, same carer: the same decision. New times and carer: another.
  assert.ok((await runAction("move_shift", { shiftId: shift.id, date: day, start: "10:00", end: "11:00" }, ctx)).ok);
  assert.equal((await log(shift.id)).length, 2);
  assert.ok((await runAction("move_shift", { shiftId: shift.id, date: day, start: "12:00", end: "13:00", carerId: carers[0] }, ctx)).ok);
  await runAction("unassign_shift", { shiftId: shift.id }, ctx);
  await runAction("book_shift", { shiftId: shift.id, carerId: carers[0] }, ctx);
  await runAction("cancel_shift", { shiftId: shift.id, by: "CARER" }, ctx);
  assert.deepEqual((await log(shift.id)).map((r) => r.endedHow), ["HANDED_OVER", "HANDED_OVER", "TAKEN_OFF", "CARER_CANCELLED"]);
});

test("a carer's own request and swap are logged as theirs; a repeating week isn't", { skip }, async () => {
  const shift = await open();
  const ask = (kind: "SHIFT" | "SWAP") => prisma.shiftRequest.create({ data: { agencyId: me.agencyId, carerId: carers[1]!, kind, shiftId: shift.id } });
  assert.ok((await decideRequest(me.agencyId, (await ask("SHIFT")).id, true, me.id)).ok);
  assert.ok((await decideRequest(me.agencyId, (await ask("SWAP")).id, true, me.id)).ok);
  assert.deepEqual((await log(shift.id)).map((r) => [r.via, r.endedHow]), [["request", "SWAPPED"]]);

  const rota = await prisma.rota.create({ data: { agencyId: me.agencyId, packageId: pkg, name: "R", lines: { create: { weekday: 0, startTime: "06:00", endTime: "07:00", carerId: carers[0] } } } });
  assert.ok((await generateFromRota(me.agencyId, rota.id, "2030-01-07")).ok);
  assert.equal(await prisma.shift.count({ where: { rotaId: rota.id, status: "BOOKED" } }), 1);
  assert.equal(await prisma.decision.count({ where: { shift: { rotaId: rota.id } } }), 0);
});
