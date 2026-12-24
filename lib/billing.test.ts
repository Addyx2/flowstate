// Plans and active carers (D77), on the demo database with a stand-in for
// Aultrum ID. Uses its own organisation and only touches what it made.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";

import { prisma } from "@/lib/db";

import { activeCarers, carerCover, checkoutUrl, monthOf, previousMonth, reportCarers } from "./billing";
import type { AllowanceView } from "./credits";

const skip = !process.env.DATABASE_URL;
let aid: Server;
let agencyId = "";
const calls: { url?: string; body: Record<string, unknown> }[] = [];

before(async () => {
  aid = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      calls.push({ url: req.url, body });
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/api/v1/allowance/carers") return res.end('{"ok":true}');
      if (body.plan === "taken") {
        res.statusCode = 409;
        return res.end('{"error":"There\'s already a plan."}');
      }
      res.end('{"url":"https://checkout.test/x"}');
    });
  });
  await new Promise<void>((d) => aid.listen(0, d));
  process.env.AULTRUM_ID_URL = `http://localhost:${(aid.address() as { port: number }).port}`;
  process.env.AULTRUM_ID_CLIENT_SECRET = "test-secret";
  if (!skip) agencyId = (await prisma.agency.create({ data: { name: `Billing test ${Date.now()}` } })).id;
});

after(async () => {
  aid?.close();
  if (agencyId) await prisma.agency.delete({ where: { id: agencyId } });
  await prisma.$disconnect();
});

test("months follow London time, and roll back over the year", () => {
  assert.equal(monthOf(new Date("2026-06-30T23:30:00Z")), "2026-07", "00:30 on 1 July in London");
  assert.equal(previousMonth("2027-01"), "2026-12");
});

test("a carer is active once they've worked a visit in the month, and counts once", { skip }, async () => {
  const pkg = await prisma.package.create({ data: { agencyId, name: "Billing P.", kind: "CARE_RECEIVER" } });
  const carers = await Promise.all(["A", "B", "C", "D"].map((lastName) => prisma.carer.create({ data: { agencyId, firstName: "Bill", lastName } })));
  const visit = (carerId: string | null, startAt: string, status: "COMPLETED" | "BOOKED" | "CANCELLED", checkedIn = false) =>
    prisma.shift.create({
      data: { agencyId, packageId: pkg.id, carerId, startAt: new Date(startAt), endAt: new Date(Date.parse(startAt) + 3_600_000), status, checkInAt: checkedIn ? new Date(startAt) : null },
    });
  await visit(carers[0].id, "2026-06-10T09:00:00Z", "COMPLETED");
  await visit(carers[0].id, "2026-06-11T09:00:00Z", "COMPLETED");
  await visit(carers[1].id, "2026-06-12T09:00:00Z", "BOOKED", true);
  await visit(carers[2].id, "2026-06-13T09:00:00Z", "BOOKED"); // never worked it
  await visit(carers[2].id, "2026-06-14T09:00:00Z", "CANCELLED", true);
  await visit(carers[3].id, "2026-06-30T23:30:00Z", "COMPLETED"); // July in London
  await visit(null, "2026-06-15T09:00:00Z", "COMPLETED");
  assert.equal(await activeCarers(agencyId, "2026-06"), 2);
  assert.equal(await activeCarers(agencyId, "2026-07"), 1);

  assert.equal(await reportCarers({ id: agencyId, name: "Billing" }, new Date("2026-07-02T09:00:00Z")), true);
  assert.deepEqual(calls.filter((c) => c.url === "/api/v1/allowance/carers").map((c) => [c.body.month, c.body.active]), [["2026-06", 2], ["2026-07", 1]]);
});

test("carers beyond the plan are an Increased Allowance", () => {
  const view = { covered: true, plan: "small", extraCarerPence: 300, plans: [{ key: "small", carers: 10 }, { key: "agreed", contact: true }] } as unknown as AllowanceView;
  assert.deepEqual(carerCover(view, 8), { included: 10, extra: 0, pence: 0 });
  assert.deepEqual(carerCover(view, 13), { included: 10, extra: 3, pence: 900 });
  assert.equal(carerCover({ ...view, plan: "agreed" }, 900), null);
  assert.equal(carerCover({ ...view, covered: false }, 900), null);
});

test("checkout gives a payment page, or says why not", async () => {
  const org = { id: "o", name: "Org" };
  assert.deepEqual(await checkoutUrl(org, { pack: "p" }, "https://f.test/account/credits", "a@b.test"), { url: "https://checkout.test/x" });
  assert.deepEqual(await checkoutUrl(org, { plan: "taken" }, "https://f.test/account/credits", "a@b.test"), { error: "There's already a plan." });
});
