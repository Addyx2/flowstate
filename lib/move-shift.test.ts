// Moving a shift, on the demo database (DATABASE_URL), in an organisation of its own.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { runAction, type Actor } from "./actions";
import { prisma } from "./db";
import { readShift, shiftTexts } from "./shift-texts";
import { generateFromRota } from "./shifts";
import { londonTime } from "./time";

const skip = !process.env.DATABASE_URL;
let me: Actor;
let pkg = "";
const carers: string[] = [];
const at = (day: string, time: string) => londonTime(day, time)!;

before(async () => {
  if (skip) return;
  const a = await prisma.agency.create({
    data: {
      name: "Move test",
      packages: { create: { kind: "CARE_RECEIVER", name: "Pkg" } },
      users: { create: { email: `move-${Date.now()}@test.invalid`, name: "Test", role: "COORDINATOR" } },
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
        // Cat has no checks, so can't be booked.
        checks: firstName === "Cat" ? undefined : { create: (["DBS", "RIGHT_TO_WORK"] as const).map((kind) => ({ kind, name: kind, expiresAt: at("2031-01-01", "00:00") })) },
      },
    });
    carers.push(c.id);
  }
});
after(async () => {
  if (me) await prisma.agency.deleteMany({ where: { id: me.agencyId } });
  await prisma.$disconnect();
});

const make = (day: string, start: string, end: string, carerId?: string, more = {}) =>
  prisma.shift.create({ data: { agencyId: me.agencyId, packageId: pkg, startAt: at(day, start), endAt: at(day, end), carerId, status: carerId ? "BOOKED" : "OPEN", ...more } });
const move = (shiftId: string, date: string, start: string, end: string, carerId?: string) => runAction("move_shift", { shiftId, date, start, end, carerId }, { user: me, via: "form" });
const read = (id: string) => prisma.shift.findUniqueOrThrow({ where: { id } });

test("a shift moves in UK time with its carer, who the office is reminded to tell", { skip }, async () => {
  const s = await make("2030-07-01", "08:00", "09:00", carers[0]);
  const r = await move(s.id, "2030-07-02", "22:00", "06:00");
  assert.ok(r.ok && /Let Ann know/.test(r.message), JSON.stringify(r));
  const now = await read(s.id);
  assert.deepEqual([now.startAt, now.endAt, now.carerId, now.status], [at("2030-07-02", "22:00"), at("2030-07-03", "06:00"), carers[0], "BOOKED"]);
  assert.equal((await move(s.id, "2030-07-02", "22:00", "06:00")).ok, false, "already there");
});

test("time and carer change together, or not at all", { skip }, async () => {
  const s = await make("2030-07-08", "08:00", "09:00", carers[0]);
  await make("2030-07-09", "08:30", "10:00", carers[1]);
  for (const [carer, why] of [[carers[1], /Clashes/], [carers[2], /Can't book/], ["not-ours", /not found/]] as const) {
    const r = await move(s.id, "2030-07-09", "08:00", "09:00", carer);
    assert.ok(!r.ok && why.test(r.error), JSON.stringify(r));
    assert.deepEqual(await read(s.id), s);
  }
  assert.ok((await move(s.id, "2030-07-09", "10:00", "11:00", carers[1])).ok);
  assert.equal((await read(s.id)).carerId, carers[1]);
  assert.ok((await move(s.id, "2030-07-10", "10:00", "11:00", "open")).ok);
  const open = await read(s.id);
  assert.deepEqual([open.carerId, open.status], [null, "OPEN"]);
});

test("a started, agency-covered or past shift stays where it is", { skip }, async () => {
  const day = "2030-07-15";
  const fixed = [await make(day, "08:00", "09:00", carers[0], { checkInAt: new Date() }), await make(day, "08:00", "09:00", undefined, { status: "SUPPLIED" }), await make("2020-07-15", "08:00", "09:00", carers[0])];
  for (const s of fixed) assert.equal((await move(s.id, day, "12:00", "13:00")).ok, false);
});

test("while carers are being texted the old time it can't move; after, they can be offered the new one", { skip }, async () => {
  const s = await make("2030-07-22", "08:00", "09:00");
  const c = await prisma.pushbotCampaign.create({ data: { agencyId: me.agencyId, shiftId: s.id } });
  const refused = await move(s.id, "2030-07-22", "10:00", "11:00");
  assert.ok(!refused.ok && /texted/.test(refused.error));
  await prisma.pushbotCampaign.update({ where: { id: c.id }, data: { status: "DONE" } });
  await prisma.shiftOffer.create({ data: { agencyId: me.agencyId, shiftId: s.id, carerId: carers[0]!, campaignId: c.id, code: "1234", status: "DECLINED" } });
  assert.ok((await move(s.id, "2030-07-22", "10:00", "11:00")).ok);
  assert.equal(await prisma.shiftOffer.count({ where: { shiftId: s.id } }), 0);
});

test("agencies asked about the old time can no longer answer it", { skip }, async () => {
  const s = await make("2030-07-29", "08:00", "09:00");
  const agency = await prisma.supplyAgency.create({ data: { agencyId: me.agencyId, name: "Supply T" } });
  const q = await prisma.supplyRequest.create({ data: { agencyId: me.agencyId, shiftId: s.id, supplyAgencyId: agency.id } });
  const r = await move(s.id, "2030-07-29", "10:00", "11:00");
  assert.ok(r.ok && /Ask again/.test(r.message));
  assert.equal((await prisma.supplyRequest.findUniqueOrThrow({ where: { id: q.id } })).status, "CANCELLED");
});

test("making the week again doesn't put a moved shift back", { skip }, async () => {
  const rota = await prisma.rota.create({ data: { agencyId: me.agencyId, packageId: pkg, name: "R", lines: { create: { weekday: 0, startTime: "08:00", endTime: "09:00" } } } });
  await generateFromRota(me.agencyId, rota.id, "2030-08-05");
  const [s] = await prisma.shift.findMany({ where: { rotaId: rota.id } });
  assert.ok((await move(s!.id, "2030-08-06", "10:00", "11:00")).ok);
  assert.ok((await move(s!.id, "2030-08-07", "10:00", "11:00")).ok);
  await generateFromRota(me.agencyId, rota.id, "2030-08-05");
  assert.equal(await prisma.shift.count({ where: { rotaId: rota.id } }), 1);
});

test("whoever can't be texted comes with the reason, so they're rung", { skip }, async () => {
  const keys = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN"] as const;
  const was = keys.map((k) => process.env[k]);
  const s = await make("2030-09-03", "06:00", "07:00", carers[0]);
  const before = await readShift(me.agencyId, s.id);
  assert.ok((await move(s.id, "2030-09-03", "07:00", "08:00", carers[1])).ok);
  const after = await readShift(me.agencyId, s.id);
  const fresh = async (x: typeof before) => ({ ...x!, carer: await prisma.carer.findUnique({ where: { id: x!.carerId! } }) });
  const why = async (now: Date) => (await shiftTexts(me.agencyId, await fresh(before), await fresh(after), now)).map((t) => t.problem);
  const noon = at("2030-09-01", "12:00");
  try {
    for (const k of keys) delete process.env[k];
    assert.match((await why(noon))[0]!, /set up/);
    for (const k of keys) process.env[k] = "test";
    await prisma.pushbot.create({ data: { agencyId: me.agencyId, enabled: true, number: `+4477009${String(Date.now()).slice(-5)}` } });
    assert.match((await why(noon))[0]!, /no mobile/);
    await prisma.carer.updateMany({ where: { agencyId: me.agencyId }, data: { phone: "07700 900123" } });
    assert.deepEqual(await why(noon), [undefined, undefined]);
    // The evening before, a text would only go at 8am, once it's started.
    assert.match((await why(at("2030-09-02", "21:00")))[0]!, /from 8am/);
    await prisma.carer.update({ where: { id: carers[1] }, data: { smsOptOutAt: new Date() } });
    assert.match((await why(noon))[0]!, /texts off/);
  } finally {
    keys.forEach((k, i) => (was[i] === undefined ? delete process.env[k] : (process.env[k] = was[i])));
  }
});
