// Pushbots (D36): fill an open shift by text, a few carers at a time.
//
// Who is offered it, and in what order, comes from the same suggestions the
// Open shifts screen shows (lib/shifts.ts): anyone with a blocker is left out.
// The first carer to reply YES is booked through bookShift, under the same
// rules as the buttons; everyone else still holding the offer is told it's
// gone. If nobody takes it, the next wave goes out after a gap. When there's
// nobody left, or the shift is about to start, the office is emailed.
import type { PushbotCampaign } from "@prisma/client";

import { recordAudit, type AuditActor } from "./audit";
import { canSpend, spendCredits } from "./credits";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { fmtRange, fullName } from "./format";
import { bookShift, offerDeclined, suggestCarers } from "./shifts";
import {
  EMERGENCY_REPLY,
  looksLikeEmergency,
  optOutWord,
  parseOfferReply,
  sendText,
  toE164,
} from "./sms";
import { absoluteUrl } from "./url";

export const KEEP_TEXT_DAYS = 90;
/** A wave isn't sent this close to the start; the office is told instead. */
const CUTOFF_MINS = 30;

/** Ends a sentence once: "Mrs C." stays "Mrs C.", not "Mrs C..". */
const end = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(n)));

/** The organisation's Pushbot, made the first time it's needed. */
export async function pushbotFor(agencyId: string) {
  return (
    (await prisma.pushbot.findUnique({ where: { agencyId } })) ??
    prisma.pushbot.upsert({
      where: { agencyId },
      create: { agencyId },
      update: {},
    })
  );
}

/** Four digits, not already in use on another open offer to the same carer. */
async function offerCode(carerId: string): Promise<string> {
  const used = new Set(
    (
      await prisma.shiftOffer.findMany({
        where: { carerId, status: "OFFERED" },
        select: { code: true },
      })
    ).map((o) => o.code),
  );
  for (;;) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!used.has(code)) return code;
  }
}

export interface Candidate {
  carerId: string;
  name: string;
  phone: string | null;
  why: string;
}

/** Who can be offered the shift by text, best first, and who can't and why. */
export async function candidates(agencyId: string, shiftId: string) {
  const [suggestions, offered, carers] = await Promise.all([
    suggestCarers(agencyId, shiftId),
    prisma.shiftOffer.findMany({
      where: { shiftId },
      select: { carerId: true },
    }),
    prisma.carer.findMany({
      where: { agencyId, status: "ACTIVE" },
      select: { id: true, phone: true, smsOptOutAt: true },
    }),
  ]);
  const already = new Set(offered.map((o) => o.carerId));
  const byId = new Map(carers.map((c) => [c.id, c]));
  const ready: Candidate[] = [];
  const left: { name: string; reason: string }[] = [];
  for (const s of suggestions) {
    const c = byId.get(s.carerId);
    const phone = toE164(c?.phone);
    if (s.blockers.length)
      left.push({ name: s.name, reason: s.blockers.join("; ") });
    else if (already.has(s.carerId))
      left.push({ name: s.name, reason: "already offered it" });
    else if (!phone) left.push({ name: s.name, reason: "no mobile number" });
    else if (c?.smsOptOutAt)
      left.push({ name: s.name, reason: "has turned texts off" });
    else
      ready.push({
        carerId: s.carerId,
        name: s.name,
        phone,
        why: s.reasons.slice(0, 3).join(", "),
      });
  }
  return { ready, left };
}

export type StartResult =
  | { ok: true; campaignId: string; offered: number }
  | { ok: false; error: string };

export async function startCampaign(
  agencyId: string,
  shiftId: string,
  by: AuditActor,
): Promise<StartResult> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "Shift not found." };
  if (shift.status !== "OPEN" || shift.carerId)
    return { ok: false, error: "Only an open shift can be filled." };
  if (shift.startAt.getTime() - Date.now() < CUTOFF_MINS * 60_000)
    return {
      ok: false,
      error: "That shift starts too soon to fill by text. Ring round instead.",
    };
  if (
    await prisma.pushbotCampaign.findFirst({
      where: { shiftId, status: "RUNNING" },
    })
  )
    return { ok: false, error: "Already filling this shift by text." };
  const credits = await canSpend(agencyId);
  if (!credits.ok) return { ok: false, error: credits.message };
  const bot = await pushbotFor(agencyId);
  const campaign = await prisma.pushbotCampaign.create({
    data: {
      agencyId,
      shiftId,
      startedById: by.id,
      waveSize: clamp(bot.waveSize, 1, 20),
      waveGapMins: clamp(bot.waveGapMins, 15, 240),
    },
  });
  await recordAudit(by, {
    action: "pushbot.start",
    summary: `Started filling ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name} by text`,
    targetType: "Shift",
    targetId: shift.id,
  });
  const offered = await runWave(campaign);
  return { ok: true, campaignId: campaign.id, offered };
}

/** Offers the shift to the next few carers. Returns how many were offered. */
async function runWave(campaign: PushbotCampaign): Promise<number> {
  const shift = await prisma.shift.findUnique({
    where: { id: campaign.shiftId },
    include: { package: true, agency: true },
  });
  if (!shift) return 0;
  const { ready } = await candidates(campaign.agencyId, campaign.shiftId);
  const next = ready.slice(0, campaign.waveSize);
  if (next.length === 0) {
    const waiting = await prisma.shiftOffer.count({
      where: { campaignId: campaign.id, status: "OFFERED" },
    });
    // Give the last wave its time to answer before giving up.
    if (waiting === 0) await finish(campaign, "exhausted");
    else
      await prisma.pushbotCampaign.update({
        where: { id: campaign.id },
        data: {
          nextWaveAt: new Date(Date.now() + campaign.waveGapMins * 60_000),
        },
      });
    return 0;
  }
  const area = shift.package.postcode?.split(" ")[0]?.toUpperCase();
  for (const c of next) {
    const code = await offerCode(c.carerId);
    const offer = await prisma.shiftOffer.create({
      data: {
        agencyId: campaign.agencyId,
        shiftId: shift.id,
        carerId: c.carerId,
        campaignId: campaign.id,
        code,
        note: c.why,
      },
    });
    await sendText({
      agencyId: campaign.agencyId,
      to: c.phone!,
      carerId: c.carerId,
      offerId: offer.id,
      body: `${shift.agency.name}: a shift ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name}${area ? ` (${area})` : ""}. Reply YES ${code} to take it or NO ${code}. First to reply gets it. Text STOP to stop these texts.`,
    });
  }
  await prisma.pushbotCampaign.update({
    where: { id: campaign.id },
    data: {
      wave: { increment: 1 },
      offersSent: { increment: next.length },
      nextWaveAt: new Date(Date.now() + campaign.waveGapMins * 60_000),
    },
  });
  return next.length;
}

type Outcome = "filled" | "exhausted" | "expired" | "cancelled";

/** Ends a campaign; those still holding the offer are told it's gone; the office hears if it wasn't filled. */
async function finish(campaign: PushbotCampaign, outcome: Outcome) {
  const ended = await prisma.pushbotCampaign.updateMany({
    where: { id: campaign.id, status: "RUNNING" },
    data: { status: "DONE", outcome, endedAt: new Date(), nextWaveAt: null },
  });
  if (ended.count === 0) return; // another server finished it first
  const open = await prisma.shiftOffer.findMany({
    where: { campaignId: campaign.id, status: "OFFERED" },
    include: { carer: true },
  });
  await prisma.shiftOffer.updateMany({
    where: { id: { in: open.map((o) => o.id) } },
    data: { status: "GONE" },
  });
  const shift = await prisma.shift.findUnique({
    where: { id: campaign.shiftId },
    include: { package: true, agency: true },
  });
  if (!shift) return;
  const label = `${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name}`;
  // Everyone who was texted the offer hears it's gone, so nobody turns up unbooked.
  for (const o of open) {
    const phone = toE164(o.carer.phone);
    if (phone && !o.carer.smsOptOutAt)
      await sendText({
        agencyId: campaign.agencyId,
        to: phone,
        carerId: o.carerId,
        offerId: o.id,
        body: `${shift.agency.name}: the shift ${end(label)} is no longer available. Thanks, no need to reply.`,
      });
  }
  if (outcome === "exhausted" || outcome === "expired") {
    const why =
      outcome === "exhausted"
        ? "Pushbots has offered it to everyone who could take it, and nobody has."
        : "It's about to start and nobody has taken it.";
    await tellOffice(
      campaign.agencyId,
      `Not filled: ${label}`,
      `${why}\n\nShift: ${label}\nSee it: ${await absoluteUrl("/persona/pushbots")}\n\nThe Pushbots page shows who was offered it, and why others weren't.`,
    );
  }
}

async function tellOffice(agencyId: string, subject: string, text: string) {
  const office = await prisma.user.findMany({
    where: {
      agencyId,
      role: { in: ["ADMIN", "COORDINATOR"] },
      deactivatedAt: null,
    },
    select: { email: true },
  });
  for (const u of office)
    await sendEmail({ to: u.email, subject, text }).catch(() => undefined);
}

export async function cancelCampaign(
  agencyId: string,
  campaignId: string,
  by: AuditActor,
): Promise<boolean> {
  const campaign = await prisma.pushbotCampaign.findFirst({
    where: { id: campaignId, agencyId, status: "RUNNING" },
  });
  if (!campaign) return false;
  await finish(campaign, "cancelled");
  await recordAudit(by, {
    action: "pushbot.cancel",
    summary: "Stopped filling a shift by text",
    targetType: "Shift",
    targetId: campaign.shiftId,
  });
  return true;
}

/** Moves running campaigns on: ends finished ones and sends due waves. Also clears old texts. */
export async function tickCampaigns(now = new Date()) {
  const running = await prisma.pushbotCampaign.findMany({
    where: { status: "RUNNING" },
    include: { shift: true },
    take: 200,
  });
  let waves = 0;
  for (const c of running) {
    try {
      if (c.shift.carerId) await finish(c, "filled");
      else if (c.shift.status === "CANCELLED" || c.shift.status === "COMPLETED")
        await finish(c, "cancelled");
      else if (c.shift.startAt.getTime() - now.getTime() < CUTOFF_MINS * 60_000)
        await finish(c, "expired");
      else if (c.nextWaveAt && c.nextWaveAt <= now) {
        // Claim the wave, so two servers ticking at once don't both send it.
        const claimed = await prisma.pushbotCampaign.updateMany({
          where: { id: c.id, nextWaveAt: c.nextWaveAt },
          data: { nextWaveAt: null },
        });
        if (claimed.count === 1) {
          await runWave(c);
          waves++;
        }
      }
    } catch (error) {
      console.error("pushbots: tick failed", c.id, error);
    }
  }
  await prisma.smsMessage.deleteMany({
    where: {
      createdAt: { lt: new Date(now.getTime() - KEEP_TEXT_DAYS * 86_400_000) },
    },
  });
  return { running: running.length, waves };
}

const LAST_TICK = "pushbots-last-tick";

/** A tick at most once a minute, from whichever request gets there first. */
export async function maybeTick(now = new Date()): Promise<void> {
  try {
    const last = await prisma.serviceKey.findUnique({
      where: { name: LAST_TICK },
    });
    if (last && now.getTime() - Number(last.value) < 60_000) return;
    if (last) {
      const claimed = await prisma.serviceKey.updateMany({
        where: { name: LAST_TICK, value: last.value },
        data: { value: String(now.getTime()) },
      });
      if (claimed.count === 0) return;
    } else {
      await prisma.serviceKey.createMany({
        data: [{ name: LAST_TICK, value: String(now.getTime()) }],
        skipDuplicates: true,
      });
    }
    await tickCampaigns(now);
  } catch (error) {
    console.error("pushbots: tick failed", error);
  }
}

// ── Replies ──────────────────────────────────────────────────────────────

/** A text to an organisation's Pushbot number. Returns the reply to send back, if any. */
export async function handleInbound(
  pushbotId: string,
  from: string,
  body: string,
  providerId: string | null,
): Promise<string | null> {
  const bot = await prisma.pushbot.findUnique({
    where: { id: pushbotId },
    include: { agency: true },
  });
  if (!bot) return null;
  const phone = toE164(from) ?? from;
  const carers = await prisma.carer.findMany({
    where: {
      agencyId: bot.agencyId,
      phone: { not: null },
      status: { not: "INACTIVE" },
    },
  });
  const carer = carers.find((c) => toE164(c.phone) === phone) ?? null;
  await prisma.smsMessage.create({
    data: {
      agencyId: bot.agencyId,
      carerId: carer?.id ?? null,
      direction: "IN",
      phone,
      body: body.slice(0, 640),
      status: "RECEIVED",
      providerId,
    },
  });
  // A text received costs a credit, but is always handled: a carer's YES or an emergency never waits on credits (D65).
  await spendCredits(bot.agencyId, "sms_in", 1, providerId ?? undefined);

  // Safety first: any hint of an emergency gets 999, and the office is told.
  if (looksLikeEmergency(body)) {
    await tellOffice(
      bot.agencyId,
      `Urgent: a text to ${bot.name} may be about an emergency`,
      `${carer ? fullName(carer) : "Someone"} (${phone}) texted ${bot.name}:\n\n"${body.slice(0, 500)}"\n\nThey were told to ring 999. Please call them back now.`,
    );
    return EMERGENCY_REPLY;
  }
  if (!carer) return null; // not one of this organisation's carers

  const opt = optOutWord(body);
  if (opt) {
    await prisma.carer.update({
      where: { id: carer.id },
      data: { smsOptOutAt: opt === "stop" ? new Date() : null },
    });
    return opt === "stop"
      ? "You won't get any more texts from this number. Text START to turn them back on."
      : "Texts from this number are back on. Text STOP at any time to stop them.";
  }

  const answer = parseOfferReply(body);
  if (!answer)
    return `Sorry, ${bot.name} only understands YES or NO with the code from an offer. For anything else, please call the office.`;
  const open = await prisma.shiftOffer.findMany({
    where: { carerId: carer.id, status: "OFFERED" },
    include: { shift: { include: { package: true } } },
    orderBy: { offeredAt: "desc" },
  });
  const offer = answer.code
    ? open.find((o) => o.code === answer.code)
    : open.length === 1
      ? open[0]
      : undefined;
  if (!offer) {
    if (answer.code) {
      const old = await prisma.shiftOffer.findFirst({
        where: { carerId: carer.id, code: answer.code },
        orderBy: { offeredAt: "desc" },
      });
      if (old) return "Sorry, that shift has already been filled.";
    }
    return open.length > 1
      ? "You have more than one offer: reply YES or NO with the code from the one you mean."
      : "There's no open offer for you right now.";
  }
  const label = `${fmtRange(offer.shift.startAt, offer.shift.endAt)} at ${offer.shift.package.name}`;

  if (!answer.accept) {
    await prisma.shiftOffer.update({
      where: { id: offer.id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    await offerDeclined(bot.agencyId, carer.id, offer.shift.packageId);
    return `Thanks, we won't book you for ${end(label)}`;
  }

  const result = await bookShift(bot.agencyId, offer.shiftId, carer.id, {
    viaOffer: true,
  });
  if (!result.ok) {
    const filled = (
      await prisma.shift.findUnique({ where: { id: offer.shiftId } })
    )?.carerId;
    await prisma.shiftOffer.update({
      where: { id: offer.id },
      data: { status: "GONE", respondedAt: new Date() },
    });
    if (filled)
      return "Sorry, that shift has just been filled. Thanks for answering.";
    await tellOffice(
      bot.agencyId,
      `Couldn't book ${fullName(carer)} by text`,
      `${fullName(carer)} said yes to ${label}, but they couldn't be booked: ${result.error}.`,
    );
    return "Sorry, we couldn't book you for that one. The office will be in touch.";
  }
  await prisma.shiftOffer.update({
    where: { id: offer.id },
    data: { status: "ACCEPTED", respondedAt: new Date() },
  });
  await recordAudit(
    { id: null, email: phone, agencyId: bot.agencyId },
    {
      action: "pushbot.booked",
      summary: `${fullName(carer)} took ${label} by text`,
      targetType: "Shift",
      targetId: offer.shiftId,
    },
  );
  const campaign = offer.campaignId
    ? await prisma.pushbotCampaign.findUnique({
        where: { id: offer.campaignId },
      })
    : null;
  if (campaign) await finish(campaign, "filled");
  return `You're booked: ${end(label)} Thanks! It's in your Aultrum carer app.`;
}
