// Cover plans, undo, memory and learning, on the demo database, each in an organisation of its own.
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { PROBLEMS, type Problem } from "../evals/cover-problems";
import { runAction, type Actor } from "./actions";
import { coverTexts, offerCoverPlans, planAway, planOpen } from "./cover";
import { prisma } from "./db";
import { lessonsFrom } from "./learning";
import { notesForPersona } from "./memory";
import { suggestCarers } from "./shifts";
import { addDays, londonMonday, londonTime } from "./time";

const skip = !process.env.DATABASE_URL;
const orgs: string[] = [];
after(async () => {
  await prisma.agency.deleteMany({ where: { id: { in: orgs } } });
  await prisma.$disconnect();
});

const monday = addDays(londonMonday(), 14);
const at = (day: number, time: string) => londonTime(addDays(monday, day), time)!;
const HERE = { lat: 51.5, lng: -0.1 };
const away = (miles = 0) => ({ lat: HERE.lat + miles / 69, lng: HERE.lng });
const DAY = 86_400_000;

async function build(p: Pick<Problem, "carers" | "visits" | "prefers" | "needsTraining" | "language">) {
  const a = await prisma.agency.create({
    data: { name: "Cover test", users: { create: { email: `cover-${Date.now()}-${Math.random()}@test.invalid`, name: "Test", role: "ADMIN" } } },
    include: { users: true },
  });
  orgs.push(a.id);
  const user: Actor = a.users[0]!;
  const role = p.needsTraining ? await prisma.jobRole.create({ data: { agencyId: a.id, name: "Role", requiredTraining: [p.needsTraining] } }) : null;
  const places = new Map<number, string>();
  const place = async (miles = 0) => {
    if (!places.has(miles)) places.set(miles, (await prisma.package.create({ data: { agencyId: a.id, kind: "CARE_RECEIVER", name: `P${miles}`, preferredCarerGender: p.prefers, language: p.language, ...away(miles) } })).id);
    return places.get(miles)!;
  };
  const first = await place();
  const ids: Record<string, string> = {};
  for (const [name, c] of Object.entries({ Sam: {}, ...p.carers } as Problem["carers"])) {
    const ok = at(400, "00:00");
    const row = await prisma.carer.create({
      data: {
        agencyId: a.id,
        firstName: name,
        lastName: "T",
        phone: "07700 900123",
        status: c.inactive ? "INACTIVE" : "ACTIVE",
        gender: c.gender,
        languages: c.speaks ?? [],
        ...away(c.miles),
        ...(c.maxHours ? { maxWeeklyHours: c.maxHours } : {}),
        checks: {
          create: [
            ...(c.check === "missing" ? [] : [{ kind: "DBS" as const, name: "DBS", expiresAt: c.check === "expired" ? new Date(Date.now() - DAY) : ok }]),
            { kind: "RIGHT_TO_WORK" as const, name: "Right to work", expiresAt: ok },
            ...(c.training ?? []).map((t) => ({ kind: "TRAINING" as const, name: t, expiresAt: ok })),
          ],
        },
      },
    });
    ids[name] = row.id;
    if (c.team) await prisma.teamMember.create({ data: { packageId: first, carerId: row.id } });
    const signals = [
      ...Array(c.visits ?? 0).fill("SHIFT_COMPLETED"),
      ...Array(c.visits ?? 0).fill("ON_TIME"),
      ...Array(c.praise ?? 0).fill("PRAISE"),
      ...Array(c.complaints ?? 0).fill("COMPLAINT"),
      ...Array(c.askedOff ?? 0).fill("SWAP_OFF"),
    ].map((kind) => ({ agencyId: a.id, kind, carerId: row.id, packageId: first, at: new Date(Date.now() - 5 * DAY) }));
    if (signals.length) await prisma.signal.createMany({ data: signals });
    for (const d of c.off ?? []) await prisma.shiftRequest.create({ data: { agencyId: a.id, carerId: row.id, kind: "TIME_OFF", status: "APPROVED", startAt: at(d, "00:00"), endAt: at(d, "23:59") } });
    for (const [d, s, e, miles] of c.booked ?? []) await prisma.shift.create({ data: { agencyId: a.id, packageId: await place(miles), carerId: row.id, status: "BOOKED", startAt: at(d, s), endAt: at(d, e) } });
  }
  const shifts: string[] = [];
  for (const [d, s, e, miles] of p.visits) shifts.push((await prisma.shift.create({ data: { agencyId: a.id, packageId: await place(miles), carerId: ids.Sam, status: "BOOKED", jobRoleId: role?.id, startAt: at(d, s), endAt: at(d, e) } })).id);
  for (const [name, c] of Object.entries(p.carers))
    if (c.beside) for (const [d, s, e, miles] of p.visits) await prisma.shift.create({ data: { agencyId: a.id, packageId: await place(miles), carerId: ids[name], status: "BOOKED", jobRoleId: role?.id, startAt: at(d, s), endAt: at(d, e) } });
  return { user, ids, shifts, packageId: first };
}

for (const p of PROBLEMS)
  test(`problem: ${p.name}`, { skip }, async () => {
    const { user, ids, shifts } = await build(p);
    const plan = (await planAway(user.agencyId, ids.Sam!, monday, addDays(monday, 6)))!;
    // Visits at the same moment can come in any order, so compare who, not which.
    const got = plan.steps.map((s) => s.pick?.name.replace(" T", "") ?? null);
    assert.equal(plan.steps.length, shifts.length);
    assert.deepEqual(got, p.expect, p.because);
  });

const WEEK: Pick<Problem, "carers" | "visits"> = {
  carers: { Ann: { team: true }, Ben: {} },
  visits: [
    [0, "08:00", "09:00"],
    [0, "08:00", "09:00"],
    [1, "08:00", "09:00"],
  ],
};
const state = (ids: string[]) => prisma.shift.findMany({ where: { id: { in: ids } }, select: { id: true, carerId: true, status: true, startAt: true }, orderBy: { id: "asc" } });

test("a plan is approved once, marks them away, and can be undone all together", { skip }, async () => {
  const { user, ids, shifts } = await build(WEEK);
  const before = await state(shifts);
  const plan = (await planAway(user.agencyId, ids.Sam!, monday, addDays(monday, 6)))!;
  const moves = plan.steps.map((s) => ({ shiftId: s.shiftId, to: s.pick?.carerId ?? "open" }));
  const input = { moves, awayCarerId: ids.Sam, from: monday, to: addDays(monday, 6) };
  const r = await runAction("cover_shifts", input, { user, via: "form" });
  assert.ok(r.ok && r.undoId, JSON.stringify(r));
  assert.match(r.message, /^3 of 3 shifts covered\. Sam T is marked away$/);
  // Marked away, so nothing suggests Sam, and no reason is kept.
  const off = await prisma.shiftRequest.findMany({ where: { carerId: ids.Sam } });
  assert.deepEqual(off.map((o) => [o.kind, o.status, o.note]), [["TIME_OFF", "APPROVED", "Added with a cover plan"]]);
  assert.ok((await suggestCarers(user.agencyId, shifts[0]!)).find((s) => s.carerId === ids.Sam)!.blockers.includes("on approved time off"));
  assert.equal(await prisma.decision.count({ where: { shiftId: { in: shifts } } }), 3);

  const texts = await coverTexts(user.agencyId, moves, { carerId: ids.Sam! });
  assert.deepEqual(texts.map((t) => t.name).sort(), ["Ann T", "Ben T", "Sam T"]);
  assert.ok(texts.every((t) => t.message.length <= 400));

  // Someone else can't undo it.
  const other = await prisma.user.create({ data: { agencyId: user.agencyId, email: `other-${Date.now()}@test.invalid`, name: "Other", role: "COORDINATOR" } });
  assert.equal((await runAction("undo_change", { undoId: r.undoId }, { user: other, via: "form" })).ok, false);
  const u = await runAction("undo_change", { undoId: r.undoId }, { user, via: "form" });
  assert.ok(u.ok, JSON.stringify(u));
  assert.deepEqual(await state(shifts), before);
  assert.equal(await prisma.shiftRequest.count({ where: { carerId: ids.Sam } }), 0);
  assert.equal(await prisma.decision.count({ where: { shiftId: { in: shifts } } }), 0);
  assert.equal((await runAction("undo_change", { undoId: r.undoId }, { user, via: "form" })).ok, false);
});

test("undo never runs over someone else's later change", { skip }, async () => {
  const { user, ids, shifts } = await build(WEEK);
  const ctx = { user, via: "form" as const };
  const first = await runAction("book_shift", { shiftId: shifts[2], carerId: ids.Ann }, ctx);
  assert.ok(first.ok && first.undoId);
  await runAction("book_shift", { shiftId: shifts[2], carerId: ids.Ben }, ctx);
  const u = await runAction("undo_change", { undoId: first.undoId }, ctx);
  assert.match(u.ok ? "" : u.error, /changed one of those shifts since/);
  assert.equal((await state([shifts[2]!]))[0]!.carerId, ids.Ben);
});

test("undoing a carer's cancellation takes the mark against them away", { skip }, async () => {
  const { user, ids, shifts } = await build(WEEK);
  const ctx = { user, via: "form" as const };
  const c = await runAction("cancel_shift", { shiftId: shifts[2], by: "CARER" }, ctx);
  const marks = () => prisma.signal.count({ where: { carerId: ids.Sam, kind: "NO_SHOW" } });
  assert.equal(await marks(), 1);
  assert.ok(c.ok && c.undoId, JSON.stringify(c));
  const u = await runAction("undo_change", { undoId: c.undoId }, ctx);
  assert.ok(u.ok, JSON.stringify(u));
  assert.equal(await marks(), 0);
  assert.equal((await state([shifts[2]!]))[0]!.status, "BOOKED");
});

test("a visit that changed after the plan was made is left alone", { skip }, async () => {
  const { user, ids, shifts } = await build(WEEK);
  await prisma.shift.update({ where: { id: shifts[2] }, data: { carerId: ids.Ben } });
  const r = await runAction("cover_shifts", { moves: shifts.map((shiftId, i) => ({ shiftId, to: i ? "open" : ids.Ann! })), awayCarerId: ids.Sam, from: monday, to: monday }, { user, via: "form" });
  assert.match(r.ok ? r.message : "", /1 of 3 shifts covered.*1 still open.*had changed, so it was left alone/);
  assert.equal((await state([shifts[2]!]))[0]!.carerId, ids.Ben);
  // Another organisation's shift or carer isn't found.
  const b = await build({ carers: {}, visits: [] });
  assert.match(((await runAction("cover_shifts", { moves: [{ shiftId: shifts[0]!, to: ids.Ben! }] }, { user: b.user, via: "form" })) as { error: string }).error, /left alone/);
});

test("each morning, open shifts put one plan in the inbox", { skip }, async () => {
  const { user, ids, shifts } = await build(WEEK);
  await prisma.shift.updateMany({ where: { id: { in: shifts } }, data: { carerId: null, status: "OPEN" } });
  const now = at(-1, "09:00");
  assert.equal((await planOpen(user.agencyId, 2, now)).steps.length, 3);
  await offerCoverPlans(now, 1000);
  await offerCoverPlans(now, 1000);
  const inbox = await prisma.inboxItem.findMany({ where: { agencyId: user.agencyId } });
  assert.deepEqual(inbox.map((i) => [i.title, i.href]), [["3 shifts have nobody booked in the next two days", "/persona/cover?open=1"]]);
  // Only this test's organisations keep what this made.
  await prisma.inboxItem.deleteMany({ where: { key: inbox[0]!.key, agencyId: { notIn: orgs } } });
  void ids;
});

test("memory is shared, and refuses care details", { skip }, async () => {
  const { user } = await build({ carers: {}, visits: [] });
  const ctx = { user, via: "form" as const };
  assert.ok((await runAction("remember", { text: "Ring the family before 9 if a visit will be late" }, ctx)).ok);
  assert.match(((await runAction("remember", { text: "Needs insulin at 8" }, ctx)) as { error: string }).error, /insulin/);
  assert.deepEqual(await notesForPersona(user.agencyId), ["Ring the family before 9 if a visit will be late"]);
  const n = await prisma.teamNote.findFirstOrThrow({ where: { agencyId: user.agencyId } });
  assert.ok((await runAction("forget", { noteId: n.id }, ctx)).ok);
  assert.deepEqual(await notesForPersona(user.agencyId), []);
});

test("it suggests a change only with enough decisions, and only since the last one", () => {
  const old = new Date("2026-01-01");
  const rows = (reasons: (string | null)[]) => reasons.map((reason) => ({ reason, rank: reason ? 2 : 1, clearCount: 3, createdAt: old }));
  const many = [...Array(8).fill("TRAVEL"), ...Array(4).fill("ASKED_FOR"), ...Array(12).fill(null)];
  assert.deepEqual(lessonsFrom(rows(many), null).map((l) => [l.what, l.to]), [["travel", "more"]]);
  assert.equal(lessonsFrom(rows(many.slice(0, 15)), null).length, 0);
  assert.equal(lessonsFrom(rows(many), { travel: { amount: "more", since: "2026-02-01" } }).length, 0);
  assert.deepEqual(lessonsFrom(rows(many), { travel: { amount: "more", since: "2025-12-01" } }).map((l) => l.to), ["much more"]);
  assert.equal(lessonsFrom(rows(many), { travel: { amount: "much more", since: "2025-12-01" } }).length, 0);
});

test("an agreed change alters the order, only an admin can make it, and it goes back", { skip }, async () => {
  const { user, ids, shifts } = await build({ carers: { Ann: { visits: 6, miles: 9 }, Ben: { miles: 4 } }, visits: [[0, "08:00", "09:00"]] });
  const first = async () => (await suggestCarers(user.agencyId, shifts[0]!, undefined, { without: [ids.Sam!] }))[0]!.name;
  assert.equal(await first(), "Ann T");
  const tune = (amount: string, role = "ADMIN") => runAction("tune_suggestions", { what: "travel", amount }, { user: { ...user, role }, via: "form" });
  assert.equal((await tune("more", "COORDINATOR")).ok, false);
  assert.ok((await tune("much more")).ok);
  assert.equal(await first(), "Ben T");
  await tune("normal");
  assert.equal(await first(), "Ann T");
});
