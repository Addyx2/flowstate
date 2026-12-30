import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { hashPassword } from "./auth";
import { MAX_FAILED_LOGINS } from "./constants";
import { prisma } from "./db";
import { DEMO_CLOSED, passwordProblem, WRONG_PASSWORD } from "./password-check";

const run = Date.now();
let agencyId = "";
const make = async (email: string) =>
  prisma.user.create({
    data: { agencyId, email, name: "Test", role: "ADMIN", passwordHash: await hashPassword("right-password") },
  });
const now = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

before(async () => {
  agencyId = (await prisma.agency.create({ data: { name: `Password ${run}` } })).id;
});
after(async () => {
  await prisma.agency.delete({ where: { id: agencyId } });
  await prisma.$disconnect();
});

test("wrong passwords lock the account, even against the right one", async () => {
  const { id } = await make(`guess-${run}@example.test`);
  assert.equal(await passwordProblem(await now(id), "right-password"), null);
  for (let i = 0; i < MAX_FAILED_LOGINS; i++)
    assert.equal(await passwordProblem(await now(id), "wrong"), WRONG_PASSWORD);
  assert.match((await passwordProblem(await now(id), "right-password"))!, /Too many failed attempts/);
});

test("guesses sent at once all count", async () => {
  const user = await make(`rush-${run}@example.test`);
  await Promise.all(Array.from({ length: MAX_FAILED_LOGINS }, () => passwordProblem(user, "wrong")));
  assert.ok((await now(user.id)).lockedUntil);
});

test("a deactivated account and the closed shared demo stay shut", async () => {
  const user = await make(`gone-${run}@example.test`);
  assert.equal(await passwordProblem({ ...user, deactivatedAt: new Date() }, "right-password"), WRONG_PASSWORD);
  const env = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  try {
    assert.equal(await passwordProblem({ ...user, email: "admin@flowstate.demo" }, "right-password"), DEMO_CLOSED);
  } finally {
    if (env === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = env;
  }
});
