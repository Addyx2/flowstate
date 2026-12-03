# Spec — Peak: rewarding carers

_Source: the founder, 2 Dec 2026 (D44, D45). Peak is built **in Canvas**, onto
the Peak Element already there, **over time, a step at a time**. This page is
what every product and tool builds Peak from._

Peak rewards carers for good work. It shows in the **Aultrum carer app** (D10),
so a carer sees their Peak whichever agency or product they work through
(Flowstate or Pleasant).

## The parts

| Part | What it is |
|---|---|
| **Chorals** | Peak's volume: the points carers earn. Everything below earns or spends Chorals. |
| **Passionboard** | A leaderboard set by a goal (D47): all time or between dates, counting open shifts picked up, visits, on-time clock-ins, praise or recognition. |
| **Co-worker Recognition** | Anybody in the organisation can recognise anybody else's work (D45). |
| **Praise** | From families and key persons (the praise link, `spec/links.md`) and from coordinators. Already recorded in Flowstate (D20). |
| **Milestones** | Moments in a carer's working life: completed visits, on-time streaks, work anniversaries, checks and training completed. |
| **Peak CV** | _Built (D51)._ An **Auto-CV** built from the carer's verified work: visits, time in care, praise, milestones, checks and training. The carer owns it and uses it to look for more opportunities later. |
| **Cashbacks** | Money back when carers shop at **partner stores**: a **flat** rate, and **natural**, coming with everyday shopping without extra steps (D45). |
| **Peak Gems** | Bigger treats: **sponsored holidays, car insurance pay-offs, gas (energy bills) and more**. A Gem is either **traded for Chorals** or **issued outright** (D45). |

## What Flowstate already has to give Peak

- Completed visits ("a visit", no Package name) and on-time check-ins (Peak
  events, D37, D46).
- When a carer started, and each check or training course recorded (D46).
- Praise, sent **without its message** (D37): a message may mention the person
  receiving care.
- Checks and training with dates (`lib/checks.ts`).

## Rules that still apply

1. **Fairness (D7, D47):** authorised absence pauses streaks; an agency's or a
   client's cancellation never counts against a carer; no leaderboards except
   Passionboard goals, which rank progress towards the goal only;
   balances are never shown to coordinators. Peak is for the carer.
2. **No care records (`scope.md`):** nothing about the person receiving care
   appears in Chorals, Praise, Milestones or the Peak CV. Visits show as work
   done (dates, hours, setting), never who or why.
3. **The carer owns their Peak CV.** It goes where they send it, nowhere else,
   and they can download or delete it (Aultrum ID, D5).
4. **Explain every Choral.** Each one says what it was for, like Peak's ledger today.

## To check before money or gifts are involved

- **Tax:** rewards given to employees can be taxable benefits. HMRC's "trivial
  benefits" exemption has limits (amount, and never cash or cash vouchers). Get
  advice on how Chorals, Cashbacks and Gems are taxed and reported.
- **Financial rules:** points that can be turned into cash, or a stored
  balance, can fall under e-money or payment-services rules. Cashback through
  partners usually runs through a regulated cashback provider.
- **Who pays:** the employer, partners and sponsors, or Aultrum. This decides
  who sees what, and the tax treatment.

## Answered (D45)

- **Where:** in Canvas, onto the current Peak Element, a step at a time.
- **Co-worker Recognition:** anybody in the organisation.
- **Chorals into money:** yes, where there is no tax implication (so within
  what's tax-free, or once advice says how it's taxed and reported).
- **Cashbacks:** flat and natural. **Gems:** traded for Chorals, or issued outright.
- **Peak CV:** built in step 10 (D51).
- **Chorals (D48, D49):** never expire, and move with the carer between
  agencies, linked by Aultrum ID. They go on perks, recognition and Gems
  anywhere; cash-outs use only Chorals earned with that employer.
- **Co-worker Recognition:** no limit on how many recognitions someone gives.

## Built, step by step (in Canvas)

1. **Step 1 — fairness and Chorals** (Canvas branch `claude/peak-step-1`):
   managers see their team by name, alphabetically, with no leaderboard, rank,
   balance, streak or badge count (Canvas no longer sends these to managers at
   all); every "points" is now Chorals. The cash-out CSV keeps its column names.
2. **Co-worker Recognition** (Canvas branch `claude/peak-step-3`):
   anyone in the organisation recognises anyone else from their own Peak
   screen, with no limit. Nobody can recognise themselves, and "Praised by a
   family" stays for families. Each recognition has a short note about the work
   (the screen reminds people to leave out the people they support) and a
   badge, and earns the person recognised a set number of Chorals: 10 by
   default, changed in Peak's settings in the Canvas console.
3. **Peak Gems** (Canvas branch `claude/peak-gems`): each organisation sets
   up its Gems in the Canvas console: a sponsored holiday, car insurance paid
   off, gas and energy bills, fuel or another treat, each with an optional
   sponsor and value. A carer **trades Chorals** for a Gem and a manager
   approves it, like any reward; a Gem set to 0 Chorals is only given. A
   manager **issues a Gem outright** from the Peak screen: no Chorals spent,
   approved at once. Flowstate shows either in its Elements activity ("was
   given the Peak Gem …"). The console notes that gifts can be taxable
   benefits; the tax questions below still stand.
4. **Cashbacks** (Canvas branch `claude/peak-cashbacks`): Aultrum adds
   partner stores in the Canvas console, each with **one flat rate** for every
   carer. Each purchase carries the store's reference (counted once) and earns
   its cashback, rounded down to the penny; it's "on its way", then "due" once
   the return window has passed, then "paid", or "returned". Carers see the
   stores and their cashback on their Peak screen with **nothing to claim**.
   The money comes from the store, not the employer, so managers never see it.
   **Prototype:** no cashback provider is connected yet, so Aultrum staff
   record the purchases a store reports. Connecting a regulated cashback
   provider (card-linked, so it's fully automatic) is a decision to come.
5. **Milestones** (Canvas branch `claude/peak-milestones`, D46): visits (1st,
   10th, 50th, 100th, 250th, 500th, 1,000th), on-time streaks (10, 25, 50, 100
   in a row), praise and co-worker recognition (1, 10, 25, 50), years with the
   team (1, 2, 3, 5, 10, 15, 20), and each training course or check completed.
   Each is kept once and earns the "milestone" setting's Chorals (default 25).
   Carers see them as a timeline on their Peak screen, with a bar to their
   next visit milestone. Flowstate now sends when a carer started and each
   check or course recorded, and visits as "a visit" without the Package name.
6. **Passionboard** (Canvas branch `claude/peak-passionboard`, D47): managers
   set goals on the Peak screen (all time, or between dates) counting open
   shifts picked up, visits completed, on-time clock-ins, praise or co-worker
   recognition. Each board ranks the top ten by progress only (never Chorals);
   ties share a place, nobody at zero is listed, and a carer further down sees
   their own place. A picked-up shift counts once it's completed. Flowstate
   now sends pick-ups (a request approved or a Pushbot offer accepted).
7. **Chorals move with the carer** (Canvas branch `claude/peak-chorals-travel`,
   D48, D49): one balance per Aultrum ID across organisations; cash-outs use
   only Chorals earned with that employer; each Choral shows where it was
   earned. Aultrum staff trust which systems may send Aultrum IDs.
8. **In the Aultrum carer app:** Flowstate's Carer API now answers the
   carer app's Peak screen with the carer's own Peak from Canvas (a
   five-minute address for that carer only, with their Aultrum ID). The shared
   contract already had the Peak screen, so it didn't change. Checked end to
   end against local Canvas: Chorals, the streak, the Passionboard, Milestones,
   Gems, recognition and Cashbacks all show. The carer app's wording now says
   Chorals (Aultrum ID branch `claude/peak-chorals-copy`).
9. **Cashback provider connection** (Canvas branch `claude/cashback-provider`,
   D50): provider-neutral, so any card-linked provider can plug in. Aultrum
   staff connect a provider in the Canvas console (its card-linking page; a
   signing secret shown once) and give each partner store the provider's
   reference. A carer taps **Link a card** on their Peak screen and links it
   on the provider's own page, so card details never reach Peak, Flowstate or
   the employer; Peak keeps only the last four digits. The provider reports
   card links and purchases (made, confirmed, refunded, paid) to a signed
   address; each purchase counts once, and purchases at other stores are
   ignored and not kept. The contract is Canvas `docs/CASHBACK_PROVIDER.md`.
   Flowstate doesn't change. Until a provider is connected, staff still
   record purchases by hand.
10. **Peak CV** (Canvas branch `claude/peak-cv`, D51): the carer's own CV,
    built from their verified work at every employer their Aultrum ID links:
    where they've worked and since when, visits completed, the share clocked
    in on time, praise and co-worker recognition (badge names only, never
    co-workers' notes), checks and training, and milestones. The carer adds a
    line in their own words, hides any section, opens and downloads it (print
    to PDF), shares a link and stops sharing, or deletes it, which kills any
    link they shared. Managers can't see or change it. Flowstate doesn't
    change: it already sends visits, on-time clock-ins, praise, start dates and
    checks.
11. Next: choose the cashback provider.

## Open questions

1. **Cashback provider:** which regulated, card-linked cashback provider
   matches purchases and pays carers? The connection is built (step 9), so
   choosing one is a setup task in the Canvas console, not new code, as long
   as it can send the signed reports in Canvas `docs/CASHBACK_PROVIDER.md`.
