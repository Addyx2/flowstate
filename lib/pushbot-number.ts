// Each organisation's Pushbot gets a UK mobile number of its own, bought on
// Aultrum's Twilio account through its API, with replies already pointed back
// here (D81, after Tenurage). An admin presses the button: it costs credits
// every month, so nothing buys one by itself.
import { spend, spent } from "./credits";
import { prisma } from "./db";
import { isDemo, NOT_IN_DEMO } from "./demo/is";
import { londonDay } from "./time";
import { buyUkMobile, smsConfigured, ukMobileBundle } from "./twilio";
import { absoluteUrl } from "./url";

const CLAIM_MS = 5 * 60_000;
const BOUGHT = "number-bought:";
const month = (at: Date) => londonDay(at).slice(0, 7);

export async function provisionNumber(
  pushbotId: string,
  now = new Date(),
): Promise<{ ok: true; number: string } | { ok: false; error: string }> {
  const bot = await prisma.pushbot.findUniqueOrThrow({
    where: { id: pushbotId },
    include: { agency: { select: { name: true } } },
  });
  if (bot.number) return { ok: true, number: bot.number };
  if (await isDemo(bot.agencyId)) return { ok: false, error: NOT_IN_DEMO };
  if (!smsConfigured())
    return { ok: false, error: "Texting isn't switched on for Flowstate yet." };
  const refusal = await spent(bot.agencyId, "number_month");
  if (refusal) return { ok: false, error: refusal.message };
  // One buyer at a time: pressing it twice mustn't buy two. A claim left by a crash lapses.
  const claimed = await prisma.pushbot.updateMany({
    where: {
      id: bot.id,
      number: null,
      OR: [
        { numberStatus: { not: "buying" } },
        { numberTriedAt: { lt: new Date(now.getTime() - CLAIM_MS) } },
      ],
    },
    data: { numberStatus: "buying", numberError: null, numberTriedAt: now },
  });
  if (!claimed.count)
    return { ok: false, error: "Its number is on its way. Check in a moment." };
  let bought: { sid: string; number: string };
  try {
    const today = await prisma.serviceKey.count({
      where: {
        name: { startsWith: BOUGHT },
        createdAt: { gte: new Date(now.getTime() - 86_400_000) },
      },
    });
    if (today >= (Number(process.env.FLOWSTATE_LIMIT_NUMBERS_PER_DAY) || 20))
      throw new Error("Daily limit on new numbers reached");
    const bundle = await ukMobileBundle();
    if (!bundle) throw new Error("No approved UK mobile regulatory bundle");
    bought = await buyUkMobile({
      name: `Pushbot · ${bot.agency.name}`,
      smsUrl: await absoluteUrl(`/api/webhooks/pushbot/${bot.id}`),
      ...bundle,
    });
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    console.error("pushbots: number not bought", bot.agencyId, raw);
    const error = /bundle|regulat|address/i.test(raw)
      ? "Its number is waiting on UK approval with the phone network. Try again once Aultrum says it's through."
      : "A number couldn't be bought just now. Try again later.";
    await prisma.pushbot.update({
      where: { id: bot.id },
      data: { numberStatus: "failed", numberError: error },
    });
    return { ok: false, error };
  }
  await prisma.pushbot.update({
    where: { id: bot.id },
    data: {
      number: bought.number,
      numberSid: bought.sid,
      numberStatus: "active",
      numberPaidMonth: month(now),
    },
  });
  await prisma.serviceKey.createMany({
    data: [{ name: `${BOUGHT}${bought.sid}`, value: bot.agencyId }],
    skipDuplicates: true,
  });
  await spend(bot.agencyId, "number_month", 1, `${bought.sid}:${month(now)}`);
  return { ok: true, number: bought.number };
}

/** Takes each bought number's charge once a month. The key makes a repeat harmless. */
export async function payForNumbers(now = new Date()): Promise<void> {
  const m = month(now);
  const due = await prisma.pushbot.findMany({
    where: {
      numberSid: { not: null },
      OR: [{ numberPaidMonth: null }, { numberPaidMonth: { not: m } }],
    },
    take: 20,
  });
  for (const b of due) {
    const { count } = await prisma.pushbot.updateMany({
      where: { id: b.id, numberPaidMonth: b.numberPaidMonth },
      data: { numberPaidMonth: m },
    });
    if (count) await spend(b.agencyId, "number_month", 1, `${b.numberSid}:${m}`);
  }
}
