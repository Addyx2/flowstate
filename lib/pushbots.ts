// Pushbots (D36): fill an open shift by text, a few carers at a time.
//
// Who is offered it, and in what order, comes from the same suggestions the
// Open shifts screen shows (lib/shifts.ts): anyone with a blocker is left out.
// The first carer to reply YES is booked through bookShift, under the same
// rules as the buttons; everyone else still holding the offer is told it's
// gone. If nobody takes it, the next wave goes out after a gap. When there's
// nobody left, or the shift is about to start, the office is told.
//
// The rules for every text (D81): only between 8am and 8pm UK time; shift
// details only, never care details; anything that changes data waits for YES
// and its code; and an answer to something the office wrote goes back to
// whoever wrote it.
import type { PushbotCampaign } from "@prisma/client";

import { recordAudit, type AuditActor } from "./audit";
import { spend, spent } from "./credits";
import { careDetail } from "./care-detail";
import { prisma } from "./db";
import { fmtDay, fmtRange, fmtTime, fullName } from "./format";
import { sendToInbox } from "./inbox";
import { payForNumbers } from "./pushbot-number";
import { bookShift, offerDeclined, suggestCarers } from "./shifts";
import {
  cantMakeIt,
  displayPhone,
  EMERGENCY_REPLY,
  looksLikeEmergency,
  optOutWord,
  parseOfferReply,
  sendText,
  sendWaiting,
  smsConfigured,
  toE164,
} from "./sms";
import {
  addDays,
  londonDay,
  londonTime,
  nextTextingTime,
  textingHours,
} from "./time";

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

/** Four digits, not already in use on anything else open for the same carer. */
async function freeCode(carerId: string): Promise<string> {
  const [offers, asked] = await Promise.all([
    prisma.shiftOffer.findMany({
      where: { carerId, status: "OFFERED" },
      select: { code: true },
    }),
    prisma.textRequest.findMany({
      where: { carerId, usedAt: null },
      select: { code: true },
    }),
  ]);
  const used = new Set([...offers, ...asked].map((o) => o.code));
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
  /** `from`: too early or late to text, so the first ones go then. */
  | { ok: true; campaignId: string; offered: number; from: Date | null }
  | { ok: false; error: string };

export async function startCampaign(
  agencyId: string,
  shiftId: string,
  by: AuditActor,
  now = new Date(),
): Promise<StartResult> {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, agencyId },
    include: { package: true },
  });
  if (!shift) return { ok: false, error: "Shift not found." };
  if (shift.status !== "OPEN" || shift.carerId)
    return { ok: false, error: "Only an open shift can be filled." };
  if (shift.startAt.getTime() - now.getTime() < CUTOFF_MINS * 60_000)
    return {
      ok: false,
      error: "That shift starts too soon to fill by text. Ring round instead.",
    };
  const from = nextTextingTime(now);
  if (shift.startAt.getTime() - from.getTime() < CUTOFF_MINS * 60_000)
    return {
      ok: false,
      error:
        "Texts only go out between 8am and 8pm, and that shift starts before then. Ring round instead.",
    };
  if (
    await prisma.pushbotCampaign.findFirst({
      where: { shiftId, status: "RUNNING" },
    })
  )
    return { ok: false, error: "Already filling this shift by text." };
  const refusal = await spent(agencyId, "sms_out");
  if (refusal) return { ok: false, error: refusal.message };
  const bot = await pushbotFor(agencyId);
  const campaign = await prisma.pushbotCampaign.create({
    data: {
      agencyId,
      shiftId,
      startedById: by.id,
      waveSize: clamp(bot.waveSize, 1, 20),
      waveGapMins: clamp(bot.waveGapMins, 15, 240),
      nextWaveAt: from > now ? from : null,
    },
  });
  await recordAudit(by, {
    action: "pushbot.start",
    summary: `Started filling ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name} by text`,
    targetType: "Shift",
    targetId: shift.id,
  });
  if (from > now)
    return { ok: true, campaignId: campaign.id, offered: 0, from };
  const offered = await runWave(campaign, now);
  return { ok: true, campaignId: campaign.id, offered, from: null };
}

/** Offers the shift to the next few carers. Returns how many were offered. */
async function runWave(
  campaign: PushbotCampaign,
  now: Date,
): Promise<number> {
  const nextWaveAt = nextTextingTime(
    new Date(now.getTime() + campaign.waveGapMins * 60_000),
  );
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
          nextWaveAt,
        },
      });
    return 0;
  }
  const area = shift.package.postcode?.split(" ")[0]?.toUpperCase();
  for (const c of next) {
    const code = await freeCode(c.carerId);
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
    await sendText(
      {
      agencyId: campaign.agencyId,
      to: c.phone!,
      carerId: c.carerId,
      offerId: offer.id,
      needsReply: true,
      expiresAt: shift.startAt,
      body: `${shift.agency.name}: a shift ${fmtRange(shift.startAt, shift.endAt)} at ${shift.package.name}${area ? ` (${area})` : ""}. Reply YES ${code} to take it or NO ${code}. First to reply gets it. Text STOP to stop these texts.`,
      },
      now,
    );
  }
  await prisma.pushbotCampaign.update({
    where: { id: campaign.id },
    data: {
      wave: { increment: 1 },
      offersSent: { increment: next.length },
      nextWaveAt,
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
        needsReply: true,
        expiresAt: shift.startAt,
        body: `${shift.agency.name}: the shift ${end(label)} is no longer available. Thanks, no need to reply.`,
      });
  }
  if (outcome === "exhausted" || outcome === "expired") {
    const why =
      outcome === "exhausted"
        ? "Pushbots has offered it to everyone who could take it, and nobody has."
        : "It's about to start and nobody has taken it.";
    await sendToInbox(campaign.agencyId, {
      key: `fill:${shift.id}`,
      from: "pushbots",
      title: `Not filled: ${label}`,
      body: `${why} The Pushbots page shows who was offered it, and why others weren't.`,
      href: "/persona/pushbots",
      urgent: true,
      email: "office",
    });
  }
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
      else if (c.nextWaveAt && c.nextWaveAt <= now && textingHours(now)) {
        // Claim the wave, so two servers ticking at once don't both send it.
        const claimed = await prisma.pushbotCampaign.updateMany({
          where: { id: c.id, nextWaveAt: c.nextWaveAt },
          data: { nextWaveAt: null },
        });
        if (claimed.count === 1) {
          await runWave(c, now);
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
  const waiting = await sendWaiting(now);
  const reminders = await sendReminders(now);
  await payForNumbers(now);
  return { running: running.length, waves, waiting, reminders };
}

// ── Reminders ────────────────────────────────────────────────────────────

/**
 * The day before, one text a carer with all of tomorrow's visits: when the
 * first starts and the last ends. Only from a Pushbot that's on with a number.
 */
export async function sendReminders(
  now = new Date(),
  agencyId?: string,
): Promise<number> {
  if (!textingHours(now) || !smsConfigured()) return 0;
  const today = londonDay(now);
  const day = addDays(today, 1);
  const bots = await prisma.pushbot.findMany({
    where: { agencyId, enabled: true, reminders: true, number: { not: null } },
    include: { agency: { select: { name: true } } },
  });
  let sent = 0;
  for (const bot of bots) {
    if (now < londonTime(today, bot.reminderAt)!) continue;
    const shifts = await prisma.shift.findMany({
      where: {
        agencyId: bot.agencyId,
        status: "BOOKED",
        startAt: {
          gte: londonTime(day)!,
          lt: londonTime(addDays(day, 1))!,
        },
        carer: {
          status: "ACTIVE",
          smsOptOutAt: null,
          phone: { not: null },
          reminders: { none: { day } },
        },
      },
      include: { carer: true, package: true },
      orderBy: { startAt: "asc" },
    });
    const byCarer = new Map<string, typeof shifts>();
    for (const s of shifts)
      byCarer.set(s.carerId!, [...(byCarer.get(s.carerId!) ?? []), s]);
    for (const [carerId, theirs] of byCarer) {
      if (sent >= 60) return sent; // the rest go with the next tick
      const phone = toE164(theirs[0]!.carer!.phone);
      if (!phone) continue;
      // Claimed first, so two servers can't both send it.
      const { count } = await prisma.shiftReminder.createMany({
        data: [{ agencyId: bot.agencyId, carerId, day }],
        skipDuplicates: true,
      });
      if (!count) continue;
      const first = theirs[0]!;
      const last = theirs.reduce((a, b) => (b.endAt > a.endAt ? b : a));
      const what =
        theirs.length === 1
          ? `${fmtTime(first.startAt)} to ${fmtTime(first.endAt)} at ${first.package.name}`
          : `${theirs.length} visits, the first at ${fmtTime(first.startAt)} (${first.package.name}), the last ending ${fmtTime(last.endAt)}`;
      await sendText(
        {
          agencyId: bot.agencyId,
          to: phone,
          carerId,
          expiresAt: first.startAt,
          body: `${bot.agency.name}: a reminder that you're booked tomorrow, ${fmtDay(first.startAt)}: ${end(what)} Reply if you can't make it.`,
        },
        now,
      );
      sent++;
    }
  }
  return sent;
}

// ── A text from the office ───────────────────────────────────────────────

export type TextResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

/** Texts a carer something the office wrote. Their answer goes back to whoever wrote it. */
export async function textCarer(
  by: { id: string; agencyId: string },
  carerId: string,
  message: string,
  now = new Date(),
): Promise<TextResult> {
  const carer = await prisma.carer.findFirst({
    where: { id: carerId, agencyId: by.agencyId, status: { not: "INACTIVE" } },
    include: { agency: { select: { name: true } } },
  });
  if (!carer) return { ok: false, error: "Carer not found." };
  const said = message.trim();
  if (!said) return { ok: false, error: "Write the text." };
  const care = careDetail(said);
  if (care)
    return {
      ok: false,
      error: `Texts carry shift details only. Take out "${care}" and use your care-records system for that.`,
    };
  const phone = toE164(carer.phone);
  if (!phone)
    return { ok: false, error: `${fullName(carer)} has no mobile number.` };
  if (carer.smsOptOutAt)
    return { ok: false, error: `${fullName(carer)} has turned texts off.` };
  const status = await sendText(
    {
      agencyId: by.agencyId,
      to: phone,
      carerId: carer.id,
      sentById: by.id,
      needsReply: true,
      body: `${carer.agency.name}: ${said}`,
    },
    now,
  );
  switch (status) {
    case "SENT":
      return { ok: true, message: `Texted ${fullName(carer)}` };
    case "WAITING":
      return {
        ok: true,
        message: `Text to ${fullName(carer)} goes at 8am: texts only go out between 8am and 8pm`,
      };
    case "NO_CREDIT":
      return {
        ok: false,
        error:
          "It wasn't sent: your organisation is out of credits or at today's limit.",
      };
    case "NOT_SENT":
      return {
        ok: false,
        error: "It wasn't sent: Pushbot is off or has no number yet.",
      };
    default:
      return {
        ok: false,
        error: "The phone network didn't accept it. Try again, or ring them.",
      };
  }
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
      // Care details aren't kept, even when someone texts them in (docs/scope.md).
      body: careDetail(body)
        ? "[Not kept: it may hold care details]"
        : body.slice(0, 640),
      status: "RECEIVED",
      providerId,
    },
  });
  // A text received costs a credit, but is always handled: a carer's YES or an emergency never waits on credits (D65).
  await spend(bot.agencyId, "sms_in", 1, providerId ?? undefined);

  // Safety first: any hint of an emergency gets 999, and the office is told.
  if (looksLikeEmergency(body)) {
    await sendToInbox(bot.agencyId, {
      key: `emergency:${providerId ?? `${phone}:${Date.now()}`}`,
      from: "pushbots",
      title: `A text to ${bot.name} may be about an emergency`,
      body: `${carer ? fullName(carer) : "Someone"} (${displayPhone(phone)}) texted.${careDetail(body) ? "" : ` They said: "${body.slice(0, 500)}"`} They were told to ring 999. Please call them back now.`,
      href: "/persona/pushbots",
      urgent: true,
      email: "office",
    });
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

  if (careDetail(body)) {
    await sendToInbox(bot.agencyId, {
      key: `text:${phone}`,
      from: "pushbots",
      title: `Ring ${fullName(carer)}`,
      body: "They texted something that may hold care details, so it wasn't kept. They've been asked to ring the office.",
      href: `/workforce/directory/${carer.id}`,
    });
    return "Please don't text care details: we haven't kept that one. Ring the office about it, or use your care-records system.";
  }

  const answer = parseOfferReply(body);
  if (!answer)
    return cantMakeIt(body)
      ? askToComeOff(bot.agencyId, carer, body)
      : passOn(bot.agencyId, carer, phone, body);
  // Nothing changes on a bare YES: the code says exactly what they're agreeing to.
  if (!answer.code) {
    const waiting = await prisma.shiftOffer.findFirst({
      where: { carerId: carer.id, status: "OFFERED" },
    });
    return waiting
      ? "Please reply YES or NO with the 4-digit code from the offer you mean."
      : passOn(bot.agencyId, carer, phone, body);
  }
  const asked = await prisma.textRequest.findFirst({
    where: {
      carerId: carer.id,
      code: answer.code,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (asked) return decideComeOff(bot.agencyId, carer, asked, answer.accept);
  const offer = await prisma.shiftOffer.findFirst({
    where: { carerId: carer.id, status: "OFFERED", code: answer.code },
    include: { shift: { include: { package: true } } },
  });
  if (!offer) {
    const old = await prisma.shiftOffer.findFirst({
      where: { carerId: carer.id, code: answer.code },
    });
    return old
      ? "Sorry, that shift has already been filled."
      : "That code isn't one of yours, or it's run out. Check the text it came in, or ring the office.";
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
    await sendToInbox(bot.agencyId, {
      key: `offer:${offer.id}`,
      from: "pushbots",
      title: `Couldn't book ${fullName(carer)} by text`,
      body: `They said yes to ${label}, but they couldn't be booked: ${result.error}.`,
      href: "/shifts/open",
      urgent: true,
      email: "office",
    });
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

type TextingCarer = { id: string; firstName: string; lastName: string };
const theirName = (c: TextingCarer) => `${c.firstName} ${c.lastName}`;

/** Their answer to something the office wrote goes to whoever wrote it, for a week. Anything else is for anyone in the office. */
async function passOn(
  agencyId: string,
  carer: TextingCarer,
  phone: string,
  body: string,
): Promise<string> {
  const last = await prisma.smsMessage.findFirst({
    where: {
      agencyId,
      phone,
      direction: "OUT",
      sentById: { not: null },
      createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
    },
    orderBy: { createdAt: "desc" },
  });
  const asker = last
    ? await prisma.user.findFirst({
        where: { id: last.sentById!, agencyId, deactivatedAt: null },
      })
    : null;
  await sendToInbox(agencyId, {
    key: `text:${phone}`,
    from: "pushbots",
    title: `${theirName(carer)} ${asker ? "answered your text" : "texted the office"}`,
    body: `"${body.trim().slice(0, 640)}"${last && asker ? `\n\nYou wrote: "${last.body}"` : ""}`,
    href: `/workforce/directory/${carer.id}`,
    userId: asker?.id ?? null,
  });
  return `Thanks, we've passed that on to ${asker ? asker.name.split(" ")[0] : "the office"}.`;
}

/** The booked visits on the next day they're working, from now to the end of tomorrow. */
async function nextDay(agencyId: string, carerId: string) {
  const now = new Date();
  const shifts = await prisma.shift.findMany({
    where: {
      agencyId,
      carerId,
      status: "BOOKED",
      startAt: { gt: now, lt: londonTime(addDays(londonDay(now), 2))! },
    },
    include: { package: true },
    orderBy: { startAt: "asc" },
  });
  const day = shifts[0] && londonDay(shifts[0].startAt);
  return shifts.filter((s) => londonDay(s.startAt) === day);
}

/** "I can't make it": the office hears at once, and YES with the code asks for the visits to be covered. */
async function askToComeOff(
  agencyId: string,
  carer: TextingCarer,
  body: string,
): Promise<string> {
  const shifts = await nextDay(agencyId, carer.id);
  const first = shifts[0];
  const what = !first
    ? ""
    : shifts.length === 1
      ? `${fmtRange(first.startAt, first.endAt)} at ${first.package.name}`
      : `your ${shifts.length} visits from ${fmtTime(first.startAt)} on ${fmtDay(first.startAt)}`;
  await sendToInbox(agencyId, {
    key: `cover:${carer.id}`,
    from: "pushbots",
    title: `${theirName(carer)} may not be able to work`,
    body: `"${body.trim().slice(0, 640)}"${first ? `\n\nTheir next: ${what.replace(/^your /, "")}. They're still booked.` : ""}`,
    href: `/workforce/directory/${carer.id}`,
    urgent: true,
    email: "office",
  });
  if (!first)
    return "Thanks, we've told the office. We can't see a visit booked for you today or tomorrow.";
  const code = await freeCode(carer.id);
  await prisma.textRequest.create({
    data: {
      agencyId,
      carerId: carer.id,
      code,
      shiftIds: shifts.map((s) => s.id),
      expiresAt: first.startAt,
    },
  });
  return `We've told the office. To ask to come off ${end(what)} Reply YES ${code}, or NO ${code}. You're still booked until they confirm.`;
}

async function decideComeOff(
  agencyId: string,
  carer: TextingCarer,
  asked: { id: string; shiftIds: string[] },
  accept: boolean,
): Promise<string> {
  const claimed = await prisma.textRequest.updateMany({
    where: { id: asked.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (!claimed.count) return "Thanks, we already have that.";
  if (!accept) return "OK, you're still booked. Thanks for telling us.";
  // Only what's still theirs, and once each.
  const shifts = await prisma.shift.findMany({
    where: {
      id: { in: asked.shiftIds },
      agencyId,
      carerId: carer.id,
      status: "BOOKED",
      requests: {
        none: { carerId: carer.id, kind: "SWAP", status: "PENDING" },
      },
    },
  });
  await prisma.shiftRequest.createMany({
    data: shifts.map((s) => ({
      agencyId,
      carerId: carer.id,
      kind: "SWAP" as const,
      shiftId: s.id,
      note: "Asked by text",
    })),
  });
  await recordAudit(
    { id: null, email: null, agencyId },
    {
      action: "pushbot.request",
      summary: `${theirName(carer)} asked by text to come off ${shifts.length} visit${shifts.length === 1 ? "" : "s"}`,
      targetType: "Carer",
      targetId: carer.id,
    },
  );
  await sendToInbox(agencyId, {
    key: `cover:${carer.id}`,
    from: "pushbots",
    title: `${theirName(carer)} asked to come off ${shifts.length} visit${shifts.length === 1 ? "" : "s"}`,
    body: "Approve it in Requests and the visits open again, ready to fill. They're still booked until you do.",
    href: "/shifts/requests",
    urgent: true,
    email: "nobody",
  });
  return "Thanks, the office has your request. You're still booked until they confirm.";
}
