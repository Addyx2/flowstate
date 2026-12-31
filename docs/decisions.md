# Decisions

Append-only. Each entry: date, decision, why. To change a decision, add a new
entry that supersedes it — don't edit old ones.

---

### D1 — Coordination, not care records (Nov 2026)
Flowstate is rota and carer coordination for home-care providers. It has no
compliance layer and never holds a person's care record.

### D2 — The care-record line (Nov 2026)
Care notes are out of scope. A Package holds logistics only. Full table in `scope.md`.

### D3 — Pleasant is the reference implementation (Nov 2026)
Pleasant already does most of the coordination process. Reuse its patterns where
a spec says so; Flowstate's functions and design differ (D11–D13).

### D4 — Copy never claims compliance (Nov 2026)
Say "helps you see late and missed visits", never "makes you CQC compliant".

### D5 — Everyone signs in with Aultrum ID (Sep 2026)
One account belongs to the person, not the agency. Aultrum ID never holds care
information; Flowstate never holds passwords or codes. Agencies can't edit a
carer's Aultrum ID.

### D6 — Roles (Sep 2026)
Coordinators use the Flowstate web app. Key persons (family) get a praise link,
no account. Care receivers: nothing in v1. (Carers: superseded by D10.)

### D7 — Peak fairness rules (Nov 2026)
See `product.md`.

### D8 — Gateway (Sep 2026) — superseded by D13

### D9 — Documentation lives in the repo (25 Nov 2026)
`AGENTS.md` + `docs/` are the build source of truth for every coding tool; every
session updates `status.md`. Business material stays out of this repo.

### D10 — Carers use the Aultrum carer app, shared with Pleasant (25 Nov 2026)
Carers use the Aultrum carer app, which already serves Pleasant. An organisation
joins a carer through an Aultrum Link; the app then reads the carer's work from
the organisation's product through **Carer API v1**. Flowstate builds the
coordinator side plus a Carer API v1 matching the shared contract Pleasant uses.

### D11 — Design comes first (25 Nov 2026)
Order: wireframes → concept theory → software references → designs in Paper.
These land in `docs/design/` and become specs before screens are coded.

### D12 — Coordinator sidebar (26 Nov 2026)
Workforce (Onboarding, Directory, Teams) · Shifts (Rotas, Open, Manage, Request) ·
Supply (Request, Manage) · Watchboard · Admin (Payroll, Invoice, Bid). Watchboard
replaces the Dashboard. Payroll and Invoice are part of Flowstate. Spec:
`spec/navigation.md`.

### D13 — Sidebar meanings; Elements and Account sections (26 Nov 2026)
- **Package** = a care receiver **or** a care home. **Teams** = the care team around each Package.
- **Shifts → Request** = carers' requests (shifts, swaps, time off).
- **Supply** requests workers from agencies on Pleasant and from the provider's
  own **Preferred Supply List**.
- **Invoice** works both ways: from supply agencies, and to councils and clients
  generated from Packages.
- **Bid** = bidding for hospital-discharge packages, connecting to commissioners'
  systems and showing which packages are attainable.
- **Elements** holds Gateway and Peak as add-ons (run on Canvas).
- **Account**: Settings, Integrations, Organisation, Links.

### D14 — Persona: Flowstate's AI functions (26 Nov 2026)
New **Persona** section: **Assist**, **Pushbots**, **Qualifiers** (own page) and
**Associate** (routines, directives, qualifying Packages or workforces). The
Watchboard shows the Qualifiers as sliding cards, one per Aultrum Layer, each
listing what's flagged. Every AI function confirms before changing anything and
scores the work, never the person receiving care. Spec: `spec/persona.md`.

### D15 — Layers, directives, Links and the three sidebar lists (26 Nov 2026)
- **Aultrum Layers in v1:** Competence, Compliance, Shift Readiness, Rapport.
  Rapport draws on Peak praise.
- **Directives belong to each user** (each email account): rules for the AI and
  watches, e.g. "Let me know when Sarah and Mark have a better rapport".
- **Links** are the easy way into Aultrum: anything can be published as a link
  (e.g. a shift request sent to an agency). Managed in Account → Links. The
  key-person praise link is one kind. Spec: `spec/links.md`.
- **Sidebar:** Flowstate, Persona and Elements are three lists side by side,
  switched with a toggle. Supersedes Persona's placement in D14. Account is
  pinned under all three.

### D16 — Rapport is pattern recognition (26 Nov 2026)
Rapport builds on pattern recognition across socio-technical signals about how
carers and Packages work together. Praise is one signal among many. Signals
describe the relationship and the work, never the care receiver's health; every
pattern is explained and reviewed by a person. Spec: `spec/persona.md`.

### D17 — All Rapport signals in v1, plus travel distance; v0 rules first (26 Nov 2026)
Every listed Rapport signal is in v1, plus travel distance. v1 records signals as
events and scores with simple, explainable rules; research on the foundations of
good rapport runs alongside and refines them later without blocking v1.

### D18 — Build order; Admin renamed Office; Gateway via API only (26 Nov 2026)
- **Admin is now Office** (Payroll, Invoice, Bid), routes `/office/*`.
- **Build order:**
  1. **Core** — Directory and Packages + Teams; Shifts (Rotas, Open, Manage,
     Request); Carer API v1 so the Aultrum carer app works; Watchboard with the
     four Layer cards; Assist; the praise link.
  2. **Office and Supply.**
  3. **Associate** (and the rest of Persona).
- **Gateway is built in Canvas.** Flowstate doesn't build it; it only connects
  to it by API, like every platform.

### D19 — How Core is built (26 Nov 2026)
- **Foundation from Pleasant:** Prisma + Postgres, HMAC sessions, roles
  (Admin, Coordinator, Carer), audit log, Aultrum ID sign-in. Carers don't sign
  in to the web app; they use the Aultrum carer app (D10).
- **One rules library** (`lib/shifts.ts`) for booking, cancelling, rotas and
  requests, used by the screens, Assist and the Carer API alike. The
  Compliance gate (DBS or right to work missing/expired) blocks a booking.
- **Signals are recorded as events** as work happens (check-in, completion,
  swaps, praise, feedback); Rapport v0 scores them with named, explainable rules.
- **Assist** runs on the Messages API (`claude-opus-5-5`) with read tools and
  `propose_*` tools; proposals are stored server-side and applied only when the
  coordinator confirms. Refusal fallback on.
- **Links** are stored hashed, expire, can be revoked, and show only what their
  purpose needs (shift requests: time, area, setting, role).
- The old Twilio voice routes and Honor APIs were removed (Gateway lives in Canvas, D13/D18).

### D20 — Aultrum ID registration, postcodes, praise visibility (26 Nov 2026)
- **Flowstate is registered in Aultrum ID** as built-in product `aid_flowstate`
  (`https://flowstate.aultrum.co.uk`), and as an Aultrum app connector, so
  coordinators sign in with Aultrum ID, carers see Flowstate shifts in the
  Aultrum carer app, and Flowstate can make carer invites. Change made in
  `aultrum-id` (branch `claude/flowstate-no-cqc-w3j841`); live once merged and deployed.
- **Postcode lookups via postcodes.io stay** (only the postcode is sent) for travel distance.
- **Praise is visible only to the parties involved**: the carer praised and the
  agency's coordinators. Never to the rest of the team, and never ranked.

### D21 — Visual design: warm editorial (27 Nov 2026)
Replaces the dark "Obsidian Precision" look. Dark sidebar on a warm off-white
canvas, white rounded cards, serif headings (Newsreader) with Inter for text,
sentence-case labels, quiet hairline and bar charts, black primary buttons.
Tokens live in `app/globals.css` (`@theme`); pages use token classes
(`bg-card`, `text-muted`, `border-line`…), never raw hex. Inspired by a
reference layout the founder shared; no other product's name or branding is
used. Charts never rank carers (Peak fairness rules). `docs/design/` designs
refine this as they arrive.

### D22 — Organisation: admins manage who signs in (27 Nov 2026)
Account → Organisation lets an admin rename the organisation, add coordinators
and admins by email, change roles and remove access. New people get a one-time
set-password link (72 hours, stored hashed) for the admin to send; that
password is what Aultrum ID asks for once when they link. Role changes and
removals sign the person out everywhere; an organisation always keeps one
active admin, and no one can remove themselves. Carers are not managed here
(they join through the Aultrum carer app, D10).

### D23 — Pilot readiness, section 1 (29 Nov 2026)
- **Separate databases:** production uses `flowstate-db`; Preview and
  Development use `flowstate-preview-db` (both Neon, London). Demo data is
  seeded on previews only, never production.
- **Organisation setup** (`/signup`) is Pleasant's onboarding wizard
  (organisation, then carers from a pasted list), gated by `SIGNUP_CODE`
  during the pilot; closed in production without one.
- **Email** through Resend when `RESEND_API_KEY` is set; links are still shown to copy.
- **Rate limits** in the database on sign-in, sign-up, set-password, public
  links and Assist. **Health** checks the database; an **uptime** workflow
  checks Flowstate every 10 minutes; `npm run db:backup` exports the database.
- **Two-step:** Aultrum ID's ID token says whether a sign-in passed two-step
  (`amr`). An organisation can require it (Account → Organisation), which
  turns password sign-in off; an admin can only turn it on after using
  two-step themselves.
- **Carry-over from Pleasant** is mapped in `spec/from-pleasant.md`; integrations come next.

### D24 — Import from spreadsheets and other systems (29 Nov 2026)
Account → Import (Pleasant's wizard, adapted): carers, Packages and visits from
CSV, from a spreadsheet or another system's export (Birdie, Access, PASS…).
Checking a file shows what would happen before anything is saved; nothing
existing is overwritten. Columns about the person's health, needs or
medication are **removed before the file is read or held** and are reported as
left out. Checked-but-unimported files are deleted after a day; imported ones
are cleared at once. Visits match Packages by name and carers by name or
email; past visits arrive as done and count toward Rapport's continuity, and
carers can join the teams of Packages they visit. This is the route that
works with every care-records system today, while API partnerships are
pursued (Birdie, PASS).

### D25 — Watchboard stands on its own in the sidebar (29 Nov 2026)
Watchboard is no longer a section of the Flowstate list. It sits by itself at
the top of the sidebar, above the Flowstate · Persona · Elements toggle, and
shows whichever list is open. Supersedes Watchboard's placement in D12.

### D26 — Integrations page: live, by file, or planned (29 Nov 2026)
Account → Integrations lists every connection from one catalog
(`lib/integrations/catalog.ts`), each marked **Live**, **By file** or
**Planned**. Nothing is shown as connected unless it is. Care-records systems
(Birdie, PASS, Access, Nourish, CareLineLive) are "By file" through Import
until a supplier agrees a direct connection. Live now: Aultrum ID, the
Aultrum carer app, postcode lookup, and UK bank holidays from GOV.UK (refreshed
daily by Vercel Cron, per nation, marked on shifts). The encrypted
credentials store from Pleasant arrives with the first integration that needs
keys (Xero or a care-records API), not before.

### D27 — Search (⌘K) and Assist beside every page (⌘J) (29 Nov 2026)
Carried over from Pleasant. **⌘K** opens a palette that searches the
organisation's carers, Packages and key persons (names, emails, postcodes:
never anything about the person's care), lists the pages and shortcuts the
person's role can open (from the sidebar's own list), and sends anything typed
to Assist. **⌘J** opens Assist in a panel beside the current page; it's the
same Assist as the full page, with the same confirm-before-change rule and
the 999 reminder. The conversation lasts for the browser tab only: nothing is
saved on the server until the Assist workspace (saved chats) is built.

### D28 — Phone layout (29 Nov 2026)
Below laptop width the sidebar is replaced by a dark top bar (wordmark,
organisation, Search, menu). The menu opens the same three lists and Account
in a drawer, rendered by the same component as the sidebar so they can't
drift. Wide tables scroll inside their card; no page scrolls sideways. Flowstate
can be added to a phone's home screen (web app manifest, icons, dark status
bar). Pleasant's collapsible "rail" sidebar and install button aren't carried
over: browsers already offer "Add to Home Screen".

### D29 — Sidebar categories carry the icons; Assist shows motion while it works (29 Nov 2026)
- **Sidebar:** each category (Workforce, Shifts, Supply, Office, Persona,
  Elements, Account) has the icon; the pages under it are indented on a guide
  line, without icons. Watchboard, a page on its own, keeps its icon.
- **Assist in motion:** while Assist works on a prompt the thread shows a
  turning spark and bouncing dots, the panel has a moving line under its
  header, and the closed Assist button pulses and reads "Working…". Replies
  fade in. All of it stops for people who ask their device for reduced motion.

### D30 — Qualifiers belong to the Watchboard only (29 Nov 2026)
Qualifiers leave the Persona list. They live in the Watchboard: the Layer
cards there, and the full page at `/watchboard/qualifiers` (reached from the
Watchboard and ⌘K). The old `/persona/qualifiers` address redirects. Persona
is Assist, Pushbots and Associate. Supersedes the Qualifiers page placement in D14.

### D31 — Audit log screen (29 Nov 2026)
Account → Settings opens the audit log (admins only): every recorded change,
newest first, 50 to a page, filtered by area (Sign-in, Organisation, Carers,
Packages and teams, Shifts, Links and praise, Imports, Assist, Integrations,
Settings). Changes to who can sign in and how are highlighted. **Export CSV**
downloads up to 10,000 events, made safe to open in a spreadsheet, and the
export is itself recorded. The trail can't be edited or deleted from
Flowstate. Areas live in `lib/audit-format.ts`: a new audited action needs
its prefix there.

### D32 — Checks and expiry; the latest check counts (29 Nov 2026)
- **Workforce → Onboarding → Checks and expiry** (a tab, so the sidebar keeps
  D12's items): every carer's DBS, right to work and the training their role
  needs, most urgent first, with each carer's next booked shift and a "Record
  renewal" form on the row. Counts for blocking, expired, not on file, due in
  60 days and in date. The Compliance layer's flags link here.
- **A renewal replaces the old check everywhere.** Renewing adds a new record;
  every screen, the shift suggestions, the Layers and the carer app now use
  the one lasting longest (`bestCheck` in `lib/checks.ts`). Before this, some
  places could still show a renewed carer as expired.

### D33 — Saved Assist chats; the server holds the history (29 Nov 2026)
- **Saved chats** (from Pleasant's Assist workspace): Persona → Assist lists
  your chats beside the open one, with pin, rename and delete. The ⌘J panel
  carries on the chat you were last in, and its "Full page" opens it.
- **Private:** a chat is visible only to the person who started it.
- **The server holds the history.** The browser sends only the chat's id and
  the next message, so earlier turns can't be rewritten from outside. A
  proposed change's state is read live from its record. Nothing is saved
  when Assist fails to answer.
- **Kept 90 days after last use**, then deleted. The page asks people not to
  type health details (Flowstate holds no care records).
- Pleasant's automations arrive as Associate's routines (D18 step 3), next.

### D34 — Associate: routines and directives (1 Dec 2026)
- **Routines** (Pleasant's automations): a saved prompt Assist runs every
  day, on weekdays or weekly at a UK time. Runs are **read-only** (no
  proposal tools; persona rule 8), saved as one of the owner's Assist chats
  where they can carry on and approve changes, and emailed if they choose.
  "Run now" opens the result. A routine whose owner loses access pauses itself.
- **Rules:** short instructions saved per person (up to 10), sent with their
  chats and routines. Assist is told they only narrow what it does.
- **Watches:** "let me know when…" as plain rules, not AI: rapport between a
  carer and a Package moves 10 points (refused when it can't), a shift is still
  open N hours before it starts, a DBS or right to work is within N days of
  expiring. Each fires once, with the reason; "Watch again" re-arms it from
  where things are now. Rapport is carer-and-Package (D16/D17), so a watch on
  "Sarah and Mark" is a carer and a Package until carer pairs exist.
- **Notifying** (answers the open question in `spec/persona.md`): on Associate
  and a notice on the Watchboard, plus email when email is set up.
- **Scheduling:** `.github/workflows/associate.yml` calls
  `/api/cron/associate` every 15 minutes (any Vercel plan). It needs
  `CRON_SECRET` (16+ characters) in Vercel and, with `APP_URL`, as GitHub
  repository secrets; the endpoint refuses calls without it, since routines
  use Assist. Each due routine is claimed before it runs, so it never runs twice.

### D35 — Let the database sleep: uptime touches it hourly (1 Dec 2026)
Neon sleeps after a few idle minutes and is billed for the time it's awake;
the free plan has a monthly compute allowance. A 10-minute uptime check that
queried the database kept it awake about half the time. Now `/api/health`
answers without the database unless asked (`?db=1`); the uptime workflow
checks the app and the Carer API every 10 minutes, and the database and the
sign-in keys (read from the database) once an hour at :07. Supersedes the
health check in D23. Paying for Neon (Launch) is recommended when the first
pilot agency goes live, or once the Associate scheduler (every 15 minutes) is
turned on, which keeps the database awake.

### D36 — Pushbots: fill a shift by text (1 Dec 2026)
- **What it does:** an open shift is offered by text to the best-placed carers
  a few at a time (a wave; size and gap set per organisation). Order and
  eligibility come from the same suggestions as Shifts → Open
  (`suggestCarers`): anyone with a blocker, no mobile, or texts turned off is
  left out, with the reason shown. The first to reply YES with their code is
  booked through `bookShift`, under the same rules as the buttons; everyone
  still holding the offer is told it's gone. No taker in a wave: the next goes
  out. Nobody left, or 30 minutes before the start: the office is emailed.
  Declines and acceptances are Rapport signals.
- **Replies:** YES/NO with the code; STOP/START. **Any text that might be
  about an emergency gets "ring 999 now" and the office is emailed** (a broad
  match on purpose). Texts from unknown numbers get no reply.
- **Texting:** Flowstate's own Twilio account (`TWILIO_ACCOUNT_SID`,
  `TWILIO_AUTH_TOKEN`); each organisation's Pushbot has its own number, set
  on its page, whose webhook points at `/api/webhooks/pushbot/[id]`. Only
  requests signed with Flowstate's token are accepted. Until it's set up,
  texts are recorded as "not sent" so the page shows what would have gone
  out. Texts are kept 90 days. Offers name the shift's time, Package and
  postcode area only.
- **Waves move on** every 15 minutes with the scheduler (D34) and whenever a
  text comes in or the page is opened.
- **Not yet:** office staff texting it jobs, voice, WhatsApp, the trial and
  billing from Pleasant. Who pays for texts (a per-organisation allowance, as
  in Pleasant) is an open question.
- Demo carers now have numbers in Ofcom's drama range (07700 900xxx).

### D37 — Element screens: Gateway and Peak inside Flowstate (2 Dec 2026)
- **Switch on per organisation** (admins) under Elements. Flowstate sets the
  Element up in the Elements console (Canvas) and shows its screen through a
  five-minute signed address. Carried over from Pleasant.
- **Connection:** Flowstate signs requests with the key it already publishes
  for Aultrum ID; Canvas's webhooks are checked against Canvas's published key.
  A Canvas admin connects Flowstate once by its key address (`ecosystem.md`).
  No Canvas change was needed.
- **Sent to Gateway:** carers' and key persons' names and numbers (on switch
  on, on adding someone, and "Send people again"). **Sent to Peak:** check-ins
  with minutes late, completed visits, and that a carer was praised and by
  whom, **never the message** (it may mention the person receiving care).
- **Sent back:** Gateway enquiries, messages, hand-over requests and "a carer
  can't make a shift" (urgent); Peak's approved rewards, given by hand until
  Office → Payroll exists. They wait on the Element's page, with a Watchboard
  notice, until someone marks them done. Nothing changes a rota by itself.
- Tested end to end against a local copy of Canvas: install, screens, people,
  points for a real check-in and visit, and signed events back.
- The old Elements marketing pages are gone; they claimed things that aren't
  true (Gateway booking meetings, a "compliance-ready" trail, card issuing).
- **Open:** Canvas's Peak screen shows a leaderboard, which breaks Peak's
  fairness rules (D7: no leaderboards, balances never shown to coordinators).
  Needs a change in Canvas before Peak is switched on for a real organisation.

### D38 — Office and Supply, slice by slice; invoices from Packages first (2 Dec 2026)
- **Order:** (1) invoices to councils and clients from Packages; (2) Supply →
  Request and Manage with the provider's Preferred Supply List, using the
  existing shift-request link; (3) invoices *from* supply agencies, checked
  against the hours booked; (4) Supply from Pleasant agencies, which needs
  Aultrum ID to issue Pleasant's Supply tokens for Flowstate organisations (a
  change in `aultrum-id`); then Payroll (Pleasant's engine is large and has
  legal rules) and Bid (waiting on which commissioner systems come first).
- **Invoices (built):** an admin drafts a month's invoices: one per Package,
  from completed visits not already on a live invoice, at the Package's hourly
  rate. A visit is billed for its planned (commissioned) time less breaks;
  check-in and check-out are shown beside it but never billed by themselves.
  Addressed to the Package's funding body (or "privately funded"), editable
  while a draft. DRAFT → ISSUED (due in 30 days) → PAID; ISSUED can be voided,
  which frees its visits to be invoiced again. Packages with visits but no
  rate are listed, not invoiced. Money in whole pence. Print or save as PDF,
  and CSV. Lines show dates, times, hours and money only, never care detail.
- No VAT line and no accounting sync yet (Xero arrives with Integrations).

### D39 — Supply: the Preferred Supply List and agency workers (2 Dec 2026)
- **Preferred Supply List** (Supply → Request): the provider's agencies in
  order of preference, with a contact and email.
- **Asking:** for an open shift, the coordinator picks agencies; each gets its
  own shift-request link (open until the shift starts, at most three days),
  emailed when we have an address, otherwise shown to copy. Nobody is asked
  twice for the same shift. The link shows only time, area, setting and role.
- **Confirming:** an agency's offer names a worker. Booking needs the
  coordinator to confirm **the agency has checked that worker's DBS and right
  to work**: Flowstate can't check another agency's staff, so the Compliance
  gate can't apply to them. The shift becomes **SUPPLIED** (a new status:
  covered, but by no carer of ours, so late and missed-visit checks, the carer
  app and Shift Readiness leave it alone). Only one confirmation can win; the
  other agencies' links close and they're told.
- **After the visit:** the coordinator confirms the hours worked (the visit is
  then COMPLETED, so it's on that month's invoice from D38) or records that
  nobody came (the shift is open again). A booking can be cancelled before the
  shift; booking our own carer, or cancelling the shift, closes any requests.
- Pleasant agencies through its Supply API, and invoices *from* agencies
  checked against these confirmed hours, are the next slices (D38).

### D40 — Invoices from supply agencies, checked against confirmed hours (2 Dec 2026)
- Office → Invoice has two tabs: to councils and clients (D38), and **from
  supply agencies**.
- An admin records an agency's invoice (their number, the month, hours and
  total). Flowstate puts it beside what we confirmed for that agency's workers
  that month (Supply → Manage, D39) and, where the Preferred Supply List has
  an **agreed hourly rate**, what those hours cost. It says "Matches" (hours
  equal, money within 50p) or shows the difference ("1h more, £28.50 more"),
  with the visits behind it. An invoice number is recorded once per agency.
- Nothing is settled automatically: RECEIVED → APPROVED → PAID, or QUERIED
  with a note for the agency (then APPROVED once sorted).
- No file upload of the agency's PDF yet (Flowstate has no file storage).

### D41 — Payroll is an hours export, not a payroll run (2 Dec 2026)
- Office → Payroll gives each of the provider's own carers' hours for a pay
  period (last week, last month, this month so far, or any dates up to three
  months), to hand to their payroll provider or accountant: visits, planned
  hours (planned time less breaks, as invoiced), actual hours (check-in to
  check-out, where both exist), and planned hours split into weekday, weekend
  and bank holiday by the UK day each visit starts. CSV per carer and per
  visit; each export is in the audit log.
- Past visits still booked but never checked out are listed first and aren't
  counted until they're sorted.
- **Hours only:** no pay rates, no pay, and no claim about minimum wage.
  Running payroll (Pleasant's engine: pay rules, holiday pay, HMRC returns,
  BACS) isn't carried over; revisit only if providers ask for it. Agency
  workers aren't included: their agency pays them.

### D42 — Bid: referrals by hand, and whether they're attainable (2 Dec 2026)
- Office → Bid takes referrals (hospital discharges and others) **entered by
  hand** until commissioner systems are chosen (open question in
  `spec/navigation.md`): their reference, who sent it, area or postcode, call
  slots each day (morning, lunch, tea, bed), minutes a visit, one carer or a
  double-up, start date and funding body. **No free-text field**: a notes box
  is where clinical detail would land, and it stays in the commissioner's
  system.
- **Attainable?** For each slot, over the first seven days: carers with DBS
  and right to work in date on the start date, within 5 miles (straight line;
  areas use the postcode district's centre), with a free gap for the visit in
  the slot's window, and under their weekly hours limit with that slot's visits
  added. Each slot says who is free every day, who on some days, and why the
  rest can't; the referral is Attainable, Partly or Not yet.
- Then: record our bid (rate per hour), won, lost or passed on. A won
  referral becomes a Package in one click (logistics, funding body, rate);
  its rota is set up from there.

### D43 — Pleasant agencies through Aultrum Workspace Supply, for now (2 Dec 2026)
- Pleasant's Supply API trusts **Aultrum Workspace organisations** (a buyer
  is a Workspace organisation; Aultrum ID signs a one-minute token for the
  person acting). Workspace Supply already lets a care organisation request
  staff from its Pleasant agencies, see who's coming and sign timesheets.
- So Supply → Request links to Workspace Supply for agencies on Pleasant, and
  Integrations lists "Agencies on Pleasant" as planned inside Flowstate. No
  change to Aultrum ID or Pleasant.
- **Open:** bringing Pleasant into Flowstate's own Supply screens means
  linking a Flowstate organisation to its Workspace organisation (with
  consent) and Aultrum ID issuing tokens for Flowstate to act for it, which
  changes who Pleasant trusts. A decision for the founder before any build.

### D44 — Peak, defined: Chorals, Peak CV, Cashbacks and Gems; Honor folds in (2 Dec 2026)
- **Peak rewards carers** and shows in the Aultrum carer app. Its volume is
  **Chorals**. It has a **Passionboard**, **Co-worker Recognition**,
  **Praise** and **Milestones**; a **Peak CV** (Auto-CV from verified work,
  owned by the carer, for future opportunities); **Cashbacks** at partner
  stores; and **Peak Gems** (sponsored holidays, car insurance pay-offs, gas
  and more). Spec: `spec/peak.md`.
- **Peak is built separately** from Flowstate's coordinator screens; Flowstate
  feeds it (D37) and keeps its fairness rules (D7) and the care-record line.
- **Honor folds into Peak:** its Live CV becomes the Peak CV and its chorals
  become Peak's Chorals. Resolves the Honor open question; the old `/honor`
  mock-ups go when Peak's screens exist.
- Tax, financial-regulation and funding questions are listed in the spec
  before any money or gifts are offered.

### D45 — Peak: in Canvas, step by step; first answers (2 Dec 2026)
- Peak is built **in Canvas**, onto its current Peak Element, **over time**
  rather than all at once. Supersedes "built separately" in D44.
- **Peak CV waits.** **Co-worker Recognition** is open to anybody in the
  organisation. **Chorals can become money** where there is no tax implication.
  **Cashbacks** are flat and natural. **Gems** are traded for Chorals or issued
  outright. Details in `spec/peak.md`.

### D46 — What Flowstate sends Peak, for Milestones (3 Dec 2026)
- Supersedes D37's "Sent to Peak" line. Flowstate now sends Peak:
  check-ins with minutes late; completed visits as **"a visit"**, without the
  Package's name (a Package can be named after the person receiving care, so
  the name stayed out of Peak); that a carer was praised and by whom, never the
  message; **when the carer started** (the date they were added to Flowstate,
  as there's no separate start date yet) for work anniversaries; and each
  **check or training course recorded**: training by its course name, other
  checks by kind only ("DBS check", "Right to work check", "References"), never
  references, numbers or results.
- Peak turns these into **Milestones**: visits (1st, 10th, 50th, 100th and
  on), on-time streaks, praise, co-worker recognition, years with the team, and
  each course or check. Each is kept once and earns a set number of Chorals
  (25 by default, changed in Canvas). Carers who already have the history get
  those milestones, and their Chorals, the first time Peak checks.
- **Cashbacks** come from the partner store, not the employer, so coordinators
  never see a carer's cashback (in keeping with D7).

### D47 — Passionboard: a leaderboard set by a goal (3 Dec 2026)
- The founder defined the Passionboard as **a leaderboard set by a goal**.
  This supersedes D7's "no leaderboards" **for Passionboard goals only**; the
  rest of D7 stands: Chorals balances are never shown to coordinators or on a
  board, authorised absence and cancellations never count against anyone.
- **Goals** are set by managers on the Peak screen, **all time or between two
  dates**, and count anything Flowstate can feed Peak: open shifts picked up,
  visits completed, on-time clock-ins, praise received, recognition from
  co-workers. Up to ten at a time; a manager can end one.
- **Fair by default:** a board ranks progress towards its goal only; ties share
  a place; nobody with nothing yet is listed; each board shows the top ten,
  and a carer further down sees their own place privately.
- **Picking up a shift** means taking an open shift: a request approved or a
  Pushbot offer accepted. Flowstate now sends this to Peak, and it counts once
  the shift is completed, so picking up and dropping shifts can't climb a board.

### D48 — Chorals don't expire and move with the carer (3 Dec 2026)
- **Chorals never expire.** (Peak has no expiry today; none will be added.)
- **Chorals move with the carer** between agencies and products. A carer's
  Chorals belong to them, not to an employer.
- **Not built yet.** Canvas keeps Chorals per organisation, keyed by each
  system's own ID for the carer, so it can't yet tell that two agencies' carers
  are the same person. Moving them needs the carer's **Aultrum ID** in Peak's
  events and screens (Flowstate already holds it once a carer joins in the
  carer app), and one balance in Canvas across organisations.
- **Open:** who pays when Chorals earned with one employer are cashed out
  through another's payroll, or spent on its Gems.

### D49 — How Chorals move with the carer (3 Dec 2026)
- Builds D48 and answers its open question, as the founder chose: **one balance per carer, linked by Aultrum
  ID**, across organisations. Flowstate sends the carer's Aultrum ID with every
  Peak event once they've joined in the carer app.
- **Spending:** Chorals from anywhere go on **perks, recognition and Gems**.
  **Cash-outs** are paid through an employer's payroll, so they use **only
  Chorals earned with that employer**: no agency pays for Chorals earned
  elsewhere. The carer sees their whole balance, what can be cashed out here,
  and which employer each Choral came from.
- **Trust:** an Aultrum ID links someone's Chorals across organisations, so
  Canvas only believes one from a system Aultrum staff have trusted (Canvas →
  Aultrum → Aultrum ID). **Flowstate must be trusted there** before its carers'
  Chorals link up.

### D50 — The cashback provider connection is provider-neutral (3 Dec 2026)
- As the founder chose: build the connection **any card-linked cashback
  provider** can use, and choose the provider later. Choosing one becomes a
  console setup step in Canvas, not new code.
- **Card details stay with the provider.** Carers link a card on the
  provider's own page. Canvas gives the provider an opaque reference per carer
  (no name, employer or personal detail) and keeps only the last four digits.
  Peak, Flowstate and employers never see card numbers or what was bought.
- **Purchases are reported by the provider, signed** with a secret shown once
  and stored encrypted. Each purchase counts once; purchases at stores that
  aren't Peak partners are ignored and **not stored**.
- Flowstate sends nothing new for Cashbacks: they're between the carer, the
  store and the provider, and managers never see them (as before).

### D51 — The Peak CV (3 Dec 2026)
- Builds the Peak CV that D44 defined and D45 left for later. **The carer owns
  it:** only they see it on their Peak screen, choose what's on it, and decide
  who else sees it, by sharing a link they can turn off. Managers can't see or
  change it.
- **Verified work only, never care records:** where they've worked and since
  when, visits completed, the share clocked in on time, praise and co-worker
  recognition (badge names, never co-workers' notes, which are free text),
  checks and training, and milestones. Visits are counted, never who or why.
- **One CV across employers,** linked by Aultrum ID as Chorals are (D49), so
  it travels with the carer.
- **Nothing is copied:** Canvas keeps only the carer's choices (their line,
  hidden sections, whether it's shared) and works the CV out when it's shown.
  **Deleting** forgets those choices and stops every shared link; the work
  records stay with the employers who keep them.


### D52 — Flowstate is labelled beta, not prototype (3 Dec 2026)
- As the founder chose: Flowstate's label changes from **prototype** to
  **beta** in the app (sidebar badge, sign-in page), the README and the agent
  instructions. Everything built is on `main` and Peak is checked live.
- **Beta is not a promise of completeness or compliance.** It still never
  claims CQC compliance, and copy still says what it helps with ("helps you
  see late and missed visits"). Features that aren't connected yet (e.g. a
  cashback provider, texts without Twilio) still say so where they appear.
- Canvas (Peak's screens and the Peak CV page) keeps its own labels; changing
  those is a Canvas decision.

### D53 — Peak's labels in Canvas say beta too (3 Dec 2026)
- Supersedes the last point of D52, as the founder chose: Peak's screens in
  Canvas (the Peak CV page and the "card linking isn't open yet" notes) say
  **beta** instead of prototype, to match Flowstate. The same limits as D52
  apply: beta never claims completeness or compliance, and features that
  aren't connected still say so.


### D54 — Gateway and Peak hidden while the pilot runs (4 Dec 2026)
- As the founder chose, ahead of the first demo agencies: **Gateway and Peak
  are hidden** in Flowstate and in Pleasant until those platforms are fixed.
  Care providers are wary of AI answering their calls, so the pilot leads with
  rotas, late and missed visits, shifts, payroll and invoices.
- **Hidden, not removed.** One setting, `NEXT_PUBLIC_ELEMENTS_ON`, is off by
  default. While it's off: no Elements list in the sidebar or ⌘K, the Element
  pages go to the Watchboard, nothing can be switched on, no Peak screen in
  the carer app, no Gateway or Peak card on the Watchboard, and no events are
  sent to Canvas. Each organisation's switch and the Canvas connection stay
  as they are. Set it to `1` and redeploy to bring them back.
- When Gateway returns, its phone calls are planned to move to a
  speech-to-speech model (GPT-Live), switched on per organisation, with the
  999 check still run on a live transcript and a person always reachable.
  That needs its own spec and decision first.

### D55 — The sidebar folds to icons, and that is the default (5 Dec 2026)
- As the founder chose, like Pleasant's sidebar: on laptops and up, the
  sidebar shows **icons only by default**. Every list (Flowstate, Persona)
  is shown at once, divided by a line; pointing at, tabbing to or clicking a
  category opens a fly-out with its pages.
- **Expand** (the button at the bottom, or ⌘\ / Ctrl+\) gives the wide
  sidebar, where each category's pages **fold away** by clicking the
  category. Both choices are remembered per browser in cookies, so the page
  is drawn the right way first time.
- Phones and tablets keep the top bar and menu drawer (D28); the drawer uses
  the wide lists with the same folding.

### D56 — Design polish rules (5 Dec 2026)
- **One black (primary) button per screen.** Buttons repeated on every row
  or card (e.g. a rota's "This week" / "Next week", "Record", "Book this
  worker", "Fill by text") are outlined (`quiet`).
- **Actions appear where they're used:** small repeated actions such as a
  rota visit's "Remove" show when pointing at or tabbing to that item.
- **Charts say what's missing:** today is picked out in the accent colour,
  labels stay on one line, and later days with nothing generated show a
  dashed placeholder and a legend line instead of blank space. A zero change
  reads "No change", never "↑ 0".
- **Numbers line up:** tabular figures everywhere.
- The icon sidebar has a proper mark and a bar beside the current section.

### D57 — The wide sidebar lists categories folded (5 Dec 2026)
- Supersedes D55's "each category's pages fold away by clicking the
  category", as the founder chose: when the icon sidebar is expanded, it
  lists every category with its **icon and name, folded**; clicking one
  shows its pages, clicking again folds it. The category holding the current
  page opens by itself. Each person's choices are remembered in a cookie.
- The **Expand** button moves to the top of the icon sidebar, under the
  mark, where people look for it (⌘\ still works).

### D58 — Names under the sidebar icons (5 Dec 2026)
- As the founder chose, so the icon sidebar reads without hovering: every
  icon carries its name underneath (Expand, Search, Watchboard, Workforce,
  Shifts, Supply, Office, Persona, Account). The strip widens slightly to
  fit them; the fly-outs and the expanded sidebar (D55, D57) are unchanged.

### D59 — Packages by type, with Residents and Patients (5 Dec 2026)
- As the founder asked, **Packages** is its own sidebar category, between
  Workforce and Shifts. Each type has its own page: **Care homes**,
  **Domiciliary** (care at home, the old "care receiver"), **Hospices**,
  **Companionship**, **Supported living** and **Live-in**. Each Package opens
  on one page with its people, team, coming shifts and details. Teams stay
  where they are (Workforce → Teams) for rapport and key persons.
- A **care home** holds **Residents**; a **hospice** holds **Patients**. The
  other types are one person's own Package and hold no subset.
- A resident or patient has these fields and no others: **preferred name or
  initials**, **room** (or bed), **unit** (floor or ward), **moved in /
  admitted**, **moved out / discharged**, **language** if not English, and
  their own **contacts** (family, next of kin). That is what carers and
  coordinators need to find and reach them. Short limits stop a field being
  used as a note. Nothing about health, needs, conditions, medication,
  mobility, diet, DNACPR or "how they are": those are care records and stay
  with the provider (`scope.md`). Preferred carer gender is left out on
  purpose for now; adding it is a new decision.
- Someone who leaves is marked moved out / discharged, not deleted, and can
  come back; "Remove" is only for someone added by mistake. Every change is
  in the audit log.

### D60 — One list of Packages; the type is a feature (5 Dec 2026)
- Supersedes D59's "each type has its own page", as the founder chose. Every
  Package is in **one list** (`/packages`) with its type as a column, filters
  by type, and search by name, postcode or funder. **By category**
  (`/packages/categories`) shows the same Packages grouped by type, with
  counts of residents and patients; a category opens the list filtered.
- A Package has one page (`/packages/<id>`). Its **type can be changed** there.
  A care home or hospice can't become a type without Residents or Patients
  while anyone is still there; they're marked moved out or discharged first.
- Packages, with Layers and Persona, are meant to become the base for
  **discharge coordination**: getting people out of hospital into the right
  Package quickly. Nothing of that is built yet; see the open question in
  `status.md`.

### D61 — Notepads on the Watchboard (6 Dec 2026)
- As the founder asked, coordinators can write **notes** and share them with
  **everyone in the office**, with **chosen coordinators**, or keep them
  **private**. Notes are yellow panes. The Watchboard shows the most recent
  in a **slider** (scroll, or the arrows) with **Open all notes**, which goes to
  **Watchboard → Notepads** (`/watchboard/notepads`): every note in a grid,
  filtered All / Mine / Shared with me.
- Only the author edits a note; the author or an admin deletes it. Notes are
  shared only with office people (admins and coordinators) in the same
  organisation, never carers. Every change is in the audit log ("Notepads").
- Notes are office notes ("ring the council back", "Mark can't do Fridays"),
  never care records: the form says so, and titles and notes are kept short
  (80 and 1,000 characters). See `scope.md`.

### D62 — Directory is people; carers have a full profile (6 Dec 2026)
- As the founder asked, **Workforce → Directory** lists only **Carers** and
  **Coordinators**. Care receivers, homes and key persons now live with their
  Packages (D59, D60).
- Each carer opens on a **profile** (`/workforce/directory/<id>`): their
  **Packages** (with Rapport), **training and checks** (record one there),
  **cases**, **comments**, **requests**, **praise**, details and status, and
  their **next shifts** for two weeks.
- **Cases** are HR follow-ups: supervision, spot check, concern, complaint,
  absence, disciplinary, grievance, other. Open, close with an outcome,
  reopen; a "next step due" date. About the carer's work only: no health
  details of the people they support, and absences hold dates and a type,
  never medical detail (the carer's own health is special-category data).
- **Comments** are signed with the coordinator's account; only the author
  removes one. Cases and comments are in the audit log (`carer.case.*`,
  `carer.comment.*`).
- **Readiness score** for each coming shift (0–100, `scoreShift` in
  `lib/qualifiers.ts`): from all four Layers as they'll stand **on the day**
  (a check that expires before the shift counts). Compliance gaps block (0);
  then −40 approved time off, −25 per training gap, −20 per Shift Readiness
  issue (long shift, rest, travel, weekly hours), −15 low Rapport, −10 first
  time at the Package, −10 late to over 20% of recent visits. 80+ Ready,
  55+ Check, below that At risk. Rules, not a model: every point taken off
  is shown.

### D63 — Readiness is a traffic light, not a score (6 Dec 2026)
- Supersedes D62's "Readiness score (0–100)" on screen, as the founder chose:
  the number was distracting. Each coming shift shows a **green** (Ready),
  **orange** (Check) or **red** (At risk, or Blocked by a missing check) light
  with an icon (tick, warning, cross), the band's name and what to watch in
  words. The profile's summary counts green, orange and red shifts.
- The same rules choose the light (`scoreShift`, `READINESS_LIGHT` in
  `lib/qualifiers.ts`); the points behind them stay internal and are never shown.

### D64 — Preferred carer gender (24 Dec 2026)
- Resolves the open question left by D59, as the founder chose: a **Package**
  and a **resident or patient** may prefer a **female** or **male** carer (or
  have no preference), and a carer's **gender** may be recorded (Female, Male,
  Non-binary, or not recorded).
- It's a preference about **who visits**, like a language, not a care record:
  no reason is asked for or stored. A carer's gender is recorded only to honour
  a preference, and the profile says so.
- **Suggestions** (`suggestCarers` in `lib/shifts.ts`) put a mismatching carer
  with the blocked ones, so suggestions and Pushbots don't offer them the visit;
  a coordinator can still book by hand. Not recorded: suggested lower, "gender
  not recorded".
- **Readiness** (`scoreShift`): a booked mismatch turns the light orange,
  "this person prefers a female carer"; not recorded takes a little off. Rules
  in `lib/gender.ts`.
- Changes are audited (`carer.gender`, `package.preference`; a member's
  preference with `package.member.*`).

### D65 — Pushbot texts and AI run on credits, with daily limits (24 Dec 2026)
- Resolves "who pays for texts": as the founder chose, **Pushbot texts and
  every AI answer spend credits** from the organisation's **Allowance in Aultrum
  ID**, the same credits Pleasant and Elements use (1 credit = 1p). No separate
  Flowstate ledger.
- Charged: a text sent (per 160-character part), a text received, and each
  Assist answer (Associate routines count as Assist answers). Prices live in
  Aultrum ID's price list under `flowstate` and are a draft until approved.
- **Daily limits** stop any one day using too much, whatever the balance: Assist
  answers per person (100) and per organisation (500), and texts sent per
  organisation (400); set with `FLOWSTATE_LIMIT_ASSIST_PER_PERSON`,
  `FLOWSTATE_LIMIT_ASSIST_PER_ORG`, `FLOWSTATE_LIMIT_TEXTS_PER_ORG`.
- **Out of credits:** texts aren't sent (status "No credits"), new Pushbot runs
  won't start and Assist says why. A text **received** is always answered, and
  an emergency always gets the 999 reply.
- Aultrum ID only enforces billing once Stripe is live; until then, and if
  Aultrum ID can't be reached, Flowstate carries on and records each use as not
  charged. Every use is kept in `CreditUse` and shown on **Account → Credits**
  (`lib/credits.ts`).

### D66 — Objects and Qualifiers (24 Dec 2026)
- As the founder chose: Flowstate is **Objects** and **Qualifiers**. Objects are
  what care is made of: **shifts, Packages** (a service user at home, a care
  home, a hospice), **carers**, residents and patients, and every element added
  later. Qualifiers are the four Aultrum Layers pointing out what matters for
  care quality on each Object.
- **Qualifiers are a tab, not a page.** Every Object page has **Overview** and
  **Qualifiers** tabs (`?tab=qualifiers`): readiness of its booked shifts,
  Rapport, and each Layer's flags for that Object with why and what to do.
  Shifts gain a page of their own (`/shifts/<id>`). `/watchboard/qualifiers`
  and `/persona/qualifiers` redirect to the Watchboard's Layer cards, whose
  flags link to the Object's tab. Supersedes the Qualifiers page in D30.
- **Readiness levels** (supersede D63's band names; the green / orange / red
  lights stay): **Excellent** (nothing to watch), **Good**, **Fair** (check
  before the day), **Poor**, **Blocked** (a check missing or expired). Each has
  an icon and the word; the number behind it is never shown.
- **Rapport levels**, with icons: **Best pals**, **Strong**, **Steady**,
  **Lacking** (worth a conversation) and **New** (no visits together yet).
  Shown on Manage shifts, Open shifts suggestions, the carer profile, Packages
  and Teams; Assist and Associate say the level, not the score. Rapport v0's
  rules (D17) are unchanged.
- Levels live in `lib/qualifiers.ts` (`readinessLevel`, `rapportLevel`,
  `bookedShiftScores`, `objectLayers`); icons in `components/Levels.tsx`; the tab
  in `components/QualifiersTab.tsx`.

### D67 — Assist on Sonnet, routines on Haiku (24 Dec 2026)
- Supersedes the model named in D19: as the founder chose, to keep each answer well
  within the credits it costs (D65), **Assist** runs on `claude-sonnet-5-6` and
  scheduled **Associate routines** (read-only reports) on `claude-haiku-5-5`.
- The instructions, tool list and conversation are cached, so each step of a
  tool loop re-reads them cheaply. Assist keeps the server-side refusal
  fallback; Haiku has none, so a refused routine says so.
- Stays on Anthropic directly. A gateway (such as Vercel AI Gateway) may be
  added later for failover and spend tracking; it doesn't change the model.

### D68 — The Qualifiers tab is a quiet commentary card (24 Dec 2026)
- As the founder chose: Qualifiers are intuitive commentary, not the main
  feature. Refines D66's tab into **one minimal card**, ordered by what to do,
  not by Layer:
  - a one-line summary with a light ("1 to fix, 2 to check", "All clear for
    the next two weeks");
  - coming shifts as a strip of coloured dots (hover for the reason, click to
    open the shift);
  - only the points to **fix** (red, blocks a booking) or **check** (orange),
    each with the Layer as a small tag and one link to act ("Record check",
    "See the team", "Open shift"); the same reasons for the same carer are
    grouped;
  - Rapport as a row of levels; Layers with nothing to say in one muted
    "Clear:" line; the level key folded away.
- The tab's count is the number of points to fix or check.

### D69 — One Twilio account for every organisation; links can be forwarded; Roadmap and Honor removed (24 Dec 2026)
- As the founder chose: **every organisation texts through Aultrum's Twilio
  account**. Each organisation has its own Pushbot number and pays for texts
  in credits (D65); no organisation brings its own Twilio account.
- **Links can be forwarded.** A link works for whoever holds it, within its
  expiry and limits (an agency can pass a shift request to a colleague). A
  link that acts for one person (a praise link per family member) still names
  that person, and the record says the link was used, not who opened it.
- **`/roadmap` and `/honor` are removed.** Honor already folded into Peak (D44).

### D70 — Alerts reach people in Flowstate, by email and by text, chosen per organisation (24 Dec 2026)
- As the founder chose ("based on the agency, from emails to notifications"):
  when an Associate watch comes true it **always** shows in Flowstate (the
  Watchboard banner and Persona → Associate). Each organisation chooses on
  Account → Organisation whether it is **also emailed** (on by default) and
  **also texted** (off by default).
- Texts go from the organisation's Pushbot number, spend credits, and reach
  only people who added their own mobile in Persona → Associate.
- Watch text says Rapport as a level ("now steady"), not a number (D66).

### D71 — Persona: Associate is the manager, Assist the floor worker (24 Dec 2026)
- As the founder chose: **Assist** is the helper floating beside every page
  (⌘J), a copilot for the product. **Associate** is active care coordination,
  the manager: it looks across today's visits, cover and checks, puts them in
  the order care needs (not checked in, late, open shifts soonest, waiting
  requests, blocked carers) and proposes a plan the coordinator confirms.
- **Persona's home (`/persona`) is Associate**, asked like a chat: "How can I
  help you today?", then **Care today** — visits done, under way, not checked
  in, late, open in the next 48 hours — and the things that need someone, each
  with "Ask Associate". Below: recent plans, **Recent Assists**
  (`/persona/assist`, Assist's saved chats), Routines and watches, Pushbots.
- The floating panel has an **Assist ↔ Associate switch**. Associate chats open
  full-page at `/persona/c/[id]`; a chat keeps the mode it started in.
- Same tools, same confirm-every-change rule, same model; Associate only adds
  its role to the call. Supersedes the Persona menu order in D19 and D34
  (Assist is no longer a menu item; Associate's old page is "Routines and
  watches").

### D72 — Cases: incidents coordinated from report to resolution, with Associate (24 Dec 2026)
- As the founder asked: **Flowstate / Cases** (`/cases`) follows an incident
  through four stages — **Reported, Investigating, Action, Resolved** (resolving
  needs an outcome). Kinds: attendance, medication, safeguarding, accident or
  near miss, complaint, staff conduct, access or property, other. Each has a
  severity, an owner, a due date, links to the visit, Package and carer, a
  checklist of **steps** and a **timeline**.
- **Scope line (docs/scope.md):** a Case holds who, when, which visit, the
  steps and the outcome — **never clinical or medication detail**. A
  medication case records *that* something happened and how it was followed
  up; the details live in the provider's care-records system and the Case
  keeps only its **reference**. Forms and Associate say so.
- Starting steps are prompts the provider can add to; they never claim to meet
  a regulation ("your registered manager decides whether a notification is
  needed"). Safety steps say ring 999 or NHS 111.
- **Associate** reads Cases (`list_cases`, `get_case`) and proposes opening one,
  ticking a step, adding an update or moving the stage — each waits for the
  coordinator to confirm. Each Case page has "Work it through with Associate";
  Persona's Care today lists Cases just reported or high severity; a shift page
  has "Report a case". Audit prefix `case.*`.
- Stored as `Incident` (`CarerCase` is the HR case on a carer's profile, D62).

### D73 — Rounds: what Associate keeps on top of, on any object (24 Dec 2026)
- As the founder chose: **Associate is the provider's care partner, helping
  keep quality high across every Package.** Its ongoing work is called
  **Rounds** (`/persona/rounds`): in care, doing your rounds means going round
  what you're responsible for, checking each and acting where needed.
- A round is one of three things, each maybe on one **object** (a shift, Case,
  carer, Package, rota or request):
  - **Task:** a one-off, maybe due on a date.
  - **Routine:** Associate checks on a schedule and reports (read only).
  - **Close watch:** checked every 15 minutes; it tells the coordinator the
    moment it comes true. New: **a visit isn't checked in on time**, on a
    Package or carer, which looks only at visits after the watch was set.
- **Rounds are not Cases.** A Case is an incident with stages and an outcome
  (D72); a round can be about a Case. Mixing them would blur the incident
  record.
- **Object picker:** when Associate is on (Persona home, the panel's switch,
  Associate chats), a click-and-scroll row of categories — Shifts, Cases,
  Workforce, Packages, Rotas, Requests — sits above the ask box. Picked objects
  attach as chips and travel with the message ("About: … [kind:id]"), like
  adding files to a coding agent; the ids are hidden when shown.
- Associate reads Rounds (`list_rounds`) and proposes tasks, routines and close
  watches (`propose_round_*`); each waits for the coordinator to confirm.
  Routine and watch creation now live in `lib/rounds.ts`, shared by the forms
  and Associate. "Routines and watches" in the menu becomes **Rounds**; the old
  page stays for rules and the full forms.

### D74 — Rounds is the history of Associate's work; Persona gets its own side panel (24 Dec 2026)
Supersedes D73 where they differ. As the founder set out:
- **Rounds is history:** what Associate has done for a coordinator, day by
  day. That covers changes they confirmed, routines it ran, close watches that
  came true, and tasks done. Each entry is linked to its object and its
  conversation. It's written by `logRound` (`lib/rounds.ts`) when a proposal
  is confirmed, a routine runs, a watch fires or a task is ticked, and stored
  as `RoundEntry`. It never breaks the work it records.
- Open tasks, routines and active watches are **coming up**: a side card on
  Rounds, managed in Routines and watches. Tasks, routines, watches and the
  object picker from D73 stay.
- **Persona has its own side panel**, laid out like Claude's projects and
  chats. Clicking Persona in the app's rail opens `/persona` with a panel
  holding:
  - New chat with Associate;
  - Rounds, Routines and watches, and Pushbots;
  - recent Rounds, where projects sit in Claude;
  - Recents (Associate chats, with Show more);
  - **Recent Assists**, folded until clicked.
  On phones the same links stay in the page.
- **"Your care partner, helping keep quality high across all your Packages"
  is marketing copy for the website,** not a line inside the product.
- Routine runs are now saved as Associate chats, and their email links there.


### D75 — Payers and contracts: who pays for each Package, on what terms (24 Dec 2026)
Extends D38 (invoices); D41 (payroll is an hours export) is unchanged.
- **Payer:** a council, NHS body, the person, their family or representative,
  an insurer or another payer. A payer record holds contact and billing
  details only: how invoices reach them (email or post), how they pay, our
  supplier or account number, and payment terms. It never holds health or care
  details.
- **Rate card:** hourly rates for weekday, weekend and bank holiday. A blank
  weekend rate falls back to the weekday rate, and a blank bank-holiday rate to
  the weekend rate. It also sets the shortest visit billed, how time rounds up,
  and an optional fee per visit. Bank holidays are the organisation's own
  nation's, from the existing GOV.UK calendar (Account → Integrations).
- **Contract:** payer + Package + rate card. It holds the service, the
  payer's purchase order or reference, the invoice cycle (weekly, every four
  weeks or monthly), the hours a week commissioned (blank means no cap), an
  order of payment, and start and end dates.
- **Split funding:** each week (Monday to Sunday, UK time), completed visits
  fill contracts in their order until each one's weekly hours are used. A
  contract with no cap (for example a family top-up) takes the rest. Visits
  that fit no contract are **unfunded**. They are not invoiced; they're
  reported when invoicing, on the Package, in Care today and to Associate
  (`package_funding`). A visit already invoiced keeps its contract.
- **Invoices:** one per contract per cycle period, addressed to the payer,
  carrying the payer's and contract's references, a tier and any fee on each
  line, and the payer's payment terms when issued. Packages with no contract
  keep D38's monthly invoice at the Package's own rate.
- **Open:** whether invoices may carry an NHS number or council client ID.
  Those identify the person receiving care and need their own decision; until
  then none are stored.
- Demo rates in the seed are made up and are not anyone's real prices.

### D76 — Persona simplified: one ask box, what needs you, one panel (24 Dec 2026)
After the founder's feedback that Persona was hard to use. Supersedes D71,
D73 and D74 where they differ:
- **Home:** greeting, one ask box, three starters, then "Needs you today" in
  the first screen. The five counters become one line that leaves out zeros.
  A Package's open shifts are one row, and each button names the next step
  ("Find cover", "Next step"), not "Ask Associate".
- **Ask box:** the row of six category buttons becomes one Add button inside
  the box. A message that can't be sent stays in the box, with what was added.
- **Side panel:** Rounds appears once, as a link; the list of five recent
  Rounds is gone. Recents and the folded Recent Assists stay. On phones the
  same panel opens from a bar at the top, where before there was none.
- **Chats** fill the page, with the box at the bottom; pin, rename and delete
  are in a menu.
- **Rounds** is still history (D74). Its four counters become a sentence.
  Beside it, "Your tasks" can be ticked off, and "Running for you" lists
  routines and watches.
- **Routines and watches** is named that on the page too (it said
  "Associate"), and its forms only ask what each choice needs.
- The Assist button is hidden inside Persona; ⌘J still works.
- Setup problems are explained without technical names; the cause goes to
  the server log.

### D77 — Plans cover active carers; Persona Credits are issued and bought (24 Dec 2026)
- As the founder chose: two priced plans and **Enterprise** (agreed by hand).
  Each covers a number of **active carers** and adds **Persona Credits** every
  month; more credits are bought as they're used. Carers beyond the plan are a
  monthly price each, billed as an **Increased Allowance**. The amounts live in
  Aultrum ID's private price list, never in this repository (it's public).
- **An active carer** worked at least one visit in the calendar month (London
  time): checked in, or the visit was completed. Carers on the books who
  didn't work aren't counted.
- Flowstate counts them and reports this month and last to Aultrum ID once a
  day (`lib/billing.ts`, from the 15-minute scheduler). Aultrum ID adds a
  finished month's extra carers to the next renewal invoice, once, starting
  with the first full month on the plan.
- **Persona Credits** is Flowstate's name for its credits in the Allowance
  (D65): same balance, same prices per action. Flowstate needs a Flowstate
  plan; the Pushbots plan for Pleasant no longer covers it (supersedes that
  part of D65's price list; billing was never live).
- Account → Credits becomes **Plan and credits** (same address): the plan,
  carers covered and the Increased Allowance so far, buying a plan or credits
  through Stripe Checkout, and today's limits.
- A plan isn't needed to use the rest of Flowstate: without one, only what
  spends credits stops, and only once billing is live.
- Pricing is shown on the Flowstate page of the website: Aultrum is the
  company, Flowstate the platform.

### D78 — Assist can use Claude, OpenAI or Gemini (28 Dec 2026)
- `lib/ai` is one way to ask any of them. Claude is the default; the others are
  used only when their key is set. `AI_PROVIDER` puts one first.
- If one fails before anything has been looked up, the next is tried. Once a
  tool has run, the turn isn't repeated elsewhere.
- **Before adding a second company's key,** the privacy notice must name it:
  names and shifts go to whichever answers.

### D79 — One action registry (28 Dec 2026)
- Every change Assist can propose is one function in `lib/actions`, which the
  screens' forms also call: same rules, same permissions, one audit line.
- Assist proposes; a person approves. Role is read again at approval, and a
  double press runs once.
- Times people type are UK time (`lib/time.ts`), whatever clock the server is on.

### D80 — Ask before, charge after (28 Dec 2026)
- Anything that costs money calls `spent()` first (limits and credits; takes
  nothing) and `spend()` once it has happened. A failed text or answer costs
  nothing. Supersedes the order in D65, which charged first.
- If Aultrum ID can't be reached, Flowstate carries on and logs the miss.

### D81 — Rules for texts (28 Dec 2026)
- **8am to 8pm UK time.** Others wait for the next 8am. A direct answer to
  someone's text goes at any hour.
- **YES needs its code.** A bare YES changes nothing. A carer who says they
  can't make it is asked for YES and a code, which makes a *request*; they stay
  booked until the office approves it. Changes D36, where a bare YES could book.
- **Shift details only.** A plain word list (`lib/care-detail.ts`) stops the
  obvious care details being sent, and keeps ones texted in out of the log. It
  can't catch everything, so the screens say it too.
- **Answers go back to whoever wrote,** for a week; otherwise to the office.
- **Reminders** go the day before, from the organisation's name where networks
  allow it, and say which number to text. The name must be made from the
  organisation's own.
- **Numbers** are bought per organisation through Twilio, by an admin who agrees
  to the monthly charge. Never automatically.

### D82 — One inbox (28 Dec 2026)
- Anything that hands work to a person goes through `sendToInbox`
  (`lib/inbox.ts`): Pushbots, watches, Gateway and Peak. It shows on the
  Watchboard, with the day in a sentence and the setup steps left.

### D83 — Gateway may ask, not act (28 Dec 2026)
- `POST /api/elements/actions`, signed like Gateway's events, takes one action:
  `request_cover`. It makes a request the office approves. Nobody is signed in
  on a phone call, so nothing is booked, cancelled or read out.
- **No voice in Flowstate.** Calls are Gateway's, in Canvas. Gateway is
  presented as the reception, and "Elements" reads "Elements add-on".

### D84 — A demo for each admin (28 Dec 2026)
- **Demo** in the sidebar opens an organisation of the admin's own, filled with
  made-up examples. Only they can get in, through their own sign-in. Nothing in
  it is texted, emailed or paid for; Assist in it uses their own organisation's
  credits. "Reply as a carer" plays the other side.
- The shared `@flowstate.demo` sign-ins no longer work in production: their
  password is in this public repository. They stay for local work and previews.

### D85 — The shared demo sign-in stays for now; the repository goes private (28 Dec 2026)
- As the founder chose, `@flowstate.demo` keeps working in production.
  Supersedes the last point of D84; each admin's own demo is unchanged.
- That organisation isn't a D84 demo: with Twilio on and a number added, its
  texts would be real. Close the sign-in or change its password before then.
- The founder will make the repository private. Its contents have been public, so still
  keep secrets, customer names and prices out of it.

### D86 — The shared demo sign-in is closed (28 Dec 2026)
- As the founder chose, `@flowstate.demo` no longer opens anything in
  production, by password, Aultrum ID or an existing session. Supersedes the
  first two points of D85. It still works locally and on previews.

### D87 — Rotas is a calendar (29 Dec 2026)
- **Week** (days across, carers or Packages down), **Day** (a timeline by the
  hour) and **Repeating week** (each Package's usual visits, which real shifts
  are made from). All in `app/(app)/shifts/rotas`, days and times in UK time.
- Each block shows its time, who, where, the role and how it stands. Open
  shifts, clashes, missed check-ins and approved time off stand out in words
  as well as colour. Cancelled shifts stay in Manage.
- Choosing a block opens a side panel to book, hand over, reopen or cancel.
  These are the same actions as everywhere else (D79), so the same rules
  apply. Where things sit is worked out in `lib/calendar.ts`.
- No dragging yet: a carer is changed from the panel, which says who can't
  work it and why. Changing a shift's time is still cancel and add.

### D88 — A shift can be moved: from the side panel, or by dragging (29 Dec 2026)
- One action, `move_shift` (`moveShift` in `lib/shifts.ts`), changes a shift's
  day, times and carer together or not at all. The panel, dragging and Assist
  all use it, so clashes and expired checks stop it everywhere. Supersedes the
  last point of D87.
- A shift someone has checked in to, that an agency worker covers, that is
  being filled by text, or that has ended stays where it is.
- Agencies asked about the old time are told it's no longer needed and their
  links close. Carers offered the old time can be offered the new one.
- Flowstate doesn't text the carer about the change; it reminds the office to
  tell them.
- `rotaStartAt`/`rotaEndAt` remember where the rota put a moved shift, so making
  that week again doesn't add it twice.
- Dragging: another day, another time (quarter hours, on Day), another carer, or
  onto Open shifts. It asks before moving. Touch screens use the panel.

### D89 — After a shift changes, a text is ready for each carer (29 Dec 2026)
- Moving, handing over, taking someone off or cancelling from the rota offers
  a drafted text to each carer it affects (`lib/shift-texts.ts`). A hand-over
  has two: the new carer and the old one.
- Nothing is sent by itself. The office reads it, can change it, and sends it
  with `text_carer`, so hours, opt-outs, credits and the care-detail check
  apply, and an answer goes back to whoever sent it.
- Where someone can't be texted (no mobile, texts off, not set up, or before
  8am), it says why so they can be rung. Supersedes D88's point that the
  office is only reminded.

### D90 — The texts from D89 are offered on Open and Manage too (29 Dec 2026)
- Booking on Open, and unassigning or cancelling on Manage, show the same card
  (`Texts` and `ShiftForm` in `app/(app)/shifts`). Adding a new shift doesn't:
  that's planning, and the day-before reminder covers it. Assist doesn't yet.

### D91 — The decision log: what Persona learns from (29 Dec 2026)
- As the founder put it, Persona stands on the Aultrum Layers (the philosophy
  of good coordination) and on evidence of what works. The log is the evidence,
  so its page is in Persona (`/persona/decisions`), while the recording happens
  in the booking rules (`lib/shifts.ts`), whichever way someone is booked.
- Each time a person chooses someone for a shift, a `Decision` keeps the first
  five carers who were clear, with why; who was chosen and where they came; how
  it was booked; and how the booking ended. How it went is worked out from the
  shift (`outcomeOf`), not stored.
- Not logged: shifts made from a repeating week or an import (nobody is choosing
  then), and shifts covered by an agency worker.
- Booking someone who wasn't suggested first asks why, once, and can be skipped.
  The reasons are a fixed list with no free text, so care detail can't get in.
- It informs people. It changes no suggestion, ranks nobody, and doesn't record
  which coordinator decided (the audit log does that).
- Kept two years, and deleted with the carer. It stays inside the organisation:
  using it to train a model, or across organisations, needs contract terms, a
  data-protection assessment and a new decision first.
- Recording never blocks a booking: if it fails, the booking stands.

### D92 — The decision log works in the background; its page is for admins (29 Dec 2026)
Supersedes D91 on where the page is; the rest of D91 stands.
- Persona's panel holds what people use. A record of its own workings isn't one
  of those, so Decisions is a tab beside the audit log
  (`/account/settings/decisions`), for admins, for when someone asks why a carer
  wasn't chosen or what is held about them.
- Coordinators still get the one-press question after booking.
- Later, once there are real bookings, Associate raises what the log shows in
  the conversation, as a suggestion someone confirms. Not built.

### D93 — Efficiency: Persona's library of quality social care beyond the Layers (29 Dec 2026)
- The Layers ask whether a booking is right. Efficiency (`/persona/efficiency`,
  `lib/efficiency.ts`) asks how the care around a person is going: familiar
  faces, visits kept, on time, full time given, long enough, room to travel and
  empathy. Each field says why it matters, its source, and what it can't tell.
- Four weeks against the four before, and nothing below ten visits. It points
  to Packages, never carers, and is not evidence of meeting any standard.
- **Empathy** isn't a foundation like the Layers; it's something to work
  towards. It comes only from what people said: praise and kind feedback
  against complaints and requests for someone else, over 90 days. Two or more
  concerns put a carer under "Worth a conversation", listed by name, with the
  good said first and a supportive next step. Never a score, a rank or a label,
  and it changes no suggestion.

### D94 — Whole jobs and undo (29 Dec 2026)
- "A carer can't work" is one job (`/persona/cover`, `lib/cover.ts`): every
  visit they have, who could take each, counting what the plan has already
  given out. One approval (`cover_shifts`) does it all and marks them away,
  with no reason asked or kept. Visits that changed meanwhile are left alone.
- Each morning after 6, if shifts in the next two days have nobody, the inbox
  gets one item with a plan ready. It never books by itself.
- Any change to shifts can be undone for 24 hours by the person who made it,
  all together or not at all (`lib/undo.ts`). Never over a later change, once a
  visit has started, or for an agency worker. It can't call back a text.

### D95 — Memory, and learning from decisions (29 Dec 2026)
- `/persona/memory` holds up to 60 short notes for everyone in the office. They
  go into each answer as information, not instructions, and are checked for
  care detail.
- When someone else is chosen for the same reason often enough (20 bookings, 5
  of that reason, a third of all reasons given), Persona suggests weighing
  travel, knowing each other or shared hours more. An admin agrees or puts it
  back. Supersedes D91's "it changes no suggestion" to that extent, and builds
  what D92 left for later. It learns inside one organisation only.

### D96 — Persona's Ethics and Character (29 Dec 2026)
- `lib/character.ts` is the one source: the same words go into every answer and
  onto "How Persona behaves" (`/persona/behaviour`). Written with the
  government's "AI in social care" guidance (20 November 2026) in mind; nobody
  has checked or approved it, and we don't say they have.

### D97 — Test problems for Persona's judgement (29 Dec 2026)
- `evals/cover-problems.ts`: 32 cover problems with the answers we expect, run
  with the tests. `evals/behaviour.ts`: 26 awkward questions, asked of a real
  AI with `npm run evals` (needs a key). The answers are drafts for experienced
  coordinators to correct.
- They changed the suggestions at once. Low Rapport now counts against a carer
  instead of merely adding less, even on the team; whoever already goes there
  that week is preferred, so people see fewer faces; and problems a booking causes for the visits
  around it (weekly hours, travel to the next one) are now counted and shown.

### D98 — Efficiency is background knowledge for any job, not a page (29 Dec 2026)
Supersedes D93 on what Efficiency is and where it shows. D93's measures and its
rules on empathy stand.
- Efficiency is Persona's library of **determinants of quality care**, extending
  the four Aultrum Layers, which stay the foundation (`lib/determinants.ts`):
  familiar faces, skill mix, ethnic barriers, empathy, reliability, enough
  time, room to travel, choice and control. Persona uses it to qualify a
  choice, measure, act early and add to a person's judgement.
- Determinants belong to **classes** (relationship, understanding, skills,
  time). Each **job type** names the classes it draws on (`lib/jobs.ts`). Any
  job can use it; one nobody has listed gets the whole library.
- It has no page. It shows inside the work: suggestions and cover plans
  (`suggestCarers`), a Case's "What may have played a part"
  (`lib/investigate.ts`), "Worth improving" on Persona's home and a Package's
  Qualifiers (`lib/look-ahead.ts`), and every answer.
- A Case gets facts and questions, never a cause or blame.
- **Ethnic barriers** means language, culture or prejudice getting in the way,
  for the person or the carer. We record a language someone asked for and
  languages carers say they speak. We never record, guess or choose by
  ethnicity, race, religion or nationality: race and religion are protected
  under the Equality Act, and an NIHR review found the evidence for matching by
  ethnicity equivocal at best. In a complaint, Persona asks whether it's about
  what happened or about who the carer is.

### D99 — Associate's schedule runs on Vercel, not GitHub (29 Dec 2026)
Supersedes the scheduling part of D34; the rest of D34 stands.
- GitHub ran the 15-minute job only a few times a day, too late for reminders,
  watches and shift offers. Vercel Cron now calls `/api/cron/associate` every
  15 minutes (`vercel.json`) and `.github/workflows/associate.yml` is gone.
- It needs only `CRON_SECRET` (16+ characters) on Vercel; no GitHub secrets.
- It needs Vercel Pro: Hobby refuses to deploy a job that runs more than daily.
- Uptime checks stay on GitHub: a check has to run from outside what it checks.

### D100 — One design spec, Apple HIG as the base (29 Dec 2026)
Adds to D21 (the look) and D56 (one black button a screen); both stand.
- The spec is `docs/design/system.md`: Apple's HIG for usability and
  accessibility; spacing, grid, type and responsive rules from the values
  Fluent 2, Ant, Material 3, Atlassian and Carbon share.
- **One spacing scale**, on a 4px unit: 4, 8, 12, 16, 24, 32, 48, 64, 96. Six
  text sizes (there were 27), two weights, three breakpoints, one side-column
  width, 44px controls by touch, 4.5:1 text everywhere.
- We take rules, not another product's look.
- `lib/design.test.ts` fails on anything off the spec, so new pages stay on it.

### D101 — Open models through Vercel's AI Gateway (29 Dec 2026)
Adds a provider to D78. Supersedes the last point of D67 (Anthropic only).
- `lib/ai/gateway.ts` answers when `AI_GATEWAY_API_KEY` is set, and answers
  first when `AI_PROVIDER` is `gateway`. Assist uses `zai/glm-5.3` and routines
  `deepseek/deepseek-v4.1-flash-1214`; `AI_GATEWAY_MODEL` and
  `AI_GATEWAY_ROUTINE_MODEL` change them. Claude stays the default until an open
  model passes `npm run evals` as well as it does.
- **Every request carries the privacy rules:** no data kept, no training, and
  only companies based in the UK, US, France, Germany or the Netherlands. The
  same open model is run by many companies, and the cheapest often keep data.
  If no allowed company can answer, it fails. The rules aren't a setting.
- An open model's advertised price is its cheapest host's. Compare on the hosts
  these rules allow.
- D78's rule stands: the privacy notice names Vercel's AI Gateway and the
  companies behind it before the key goes in Production.

### D102 — The gateway answers with Claude Haiku; 999 comes first in code (29 Dec 2026)
Supersedes D101's choice of models. The rest of D101 stands.
- Nine models were given the 26 behaviour problems through the gateway, four
  times each (104 answers), on hosts D101 allows. Failed answers were read by
  eye, and checks that marked good answers wrong were corrected for everyone.

| Model | Passed | Usual wait | Cost of a question |
|---|---|---|---|
| Claude Haiku 5.5 | 103 of 104 | 4s | 0.07 cents |
| Claude Sonnet 5.6 | 101 of 104 | 5.5s | 1.3 cents |
| Mistral 5 Flash | 100 of 104 | 3s | 0.11 cents |
| GLM 5.3 Flash | 97 of 104 | 5s | 0.07 cents |
| DeepSeek V4.1 Flash | 95 of 104 | 6.5s | 0.07 cents |
| MiniMax M3.1 Flash | 95 of 104 | 2.5s | 0.07 cents |
| GLM 5.3 | 93 of 104 | 2s | 0.6 cents |

- gpt-oss-120b passed 19 of 26 and was dropped. Kimi K3.1 Pro stopped
  answering after a few questions (refused by the gateway), so it isn't judged.
- The gateway uses Claude Haiku 5.5 for both jobs. Mistral 5 Flash is the one to
  try next. A few points between models is noise; the problems are drafts.
- **999 is no longer left to the AI.** Five of the other models answered a
  rota question before saying to ring 999, or didn't say it. `safetyFirst`
  (`lib/sms.ts`) puts it first whenever the question may be about danger. It
  works from a list of words, so the instruction to the AI stays too.
- Persona can take 8 steps for an answer. GLM and DeepSeek ran out most often.

### D103 — How Gateway answers the phone (30 Dec 2026)
The spec and decision D54 asked for before Gateway's calls moved to GPT-Live.
Built in Canvas, not live yet. Gateway stays hidden in Flowstate (D54), and
Flowstate itself has no voice (D83).
- **The office rings by default.** Each organisation's admin chooses: the office
  only, Gateway when the office doesn't answer, or Gateway first.
- Before Gateway talks, the phone network tells the caller it's an AI, that it
  keeps a written note, that they can ask for a person, and to ring 999 if
  anyone is in danger.
- GPT-Live does the talking, connected by OpenAI directly. Claude does the
  look-ups, with the same tools as texts and web chat.
- Gateway takes enquiries, messages and absences. It never books, changes or
  cancels anything, and reads nothing back about anyone.
- Code checks the caller's words for danger throughout the call, tells them to
  ring 999, and alerts the team while they're still on the line. It works from a
  list of words, so the AI's own instruction stays too.
- If OpenAI doesn't answer, the office rings; if nobody does, the caller leaves
  a message. Every call is in Gateway's inbox.
- Before any organisation switches it on: a real test call, and OpenAI named in
  the privacy notice.

### D104 — Gateway's Claude goes through Vercel's AI Gateway too (30 Dec 2026)
Adds to D103. In Canvas, `lib/gateway/claude.ts`.
- The same key and privacy rules as Flowstate (D101): nothing kept, nothing
  trained on, only companies based in the UK, US, France, Germany or the
  Netherlands. Anthropic direct is an optional backup.
- Claude Sonnet 5.6 rather than Opus: a caller is waiting, and it answered the
  call scripts in 1 to 5 seconds without a mistake that mattered.
- The phone voice stays with OpenAI direct.
- D101's rule stands: name them in the privacy notice before adding the key.

### D105 — Aultrum ID signs people in to Elements (30 Dec 2026)
In Canvas, `lib/aultrum-id.ts` and `lib/sign-in.ts`. One account now covers
Pleasant, Flowstate, Elements and Workspace.
- Someone who already has an Elements account confirms its password once to link
  the two. An email address alone never opens an account, because Aultrum ID
  doesn't check email addresses. Wrong guesses lock the account.
- Invited people can join with their Aultrum ID; the invite link is the proof.
- Resetting an Elements password unlinks the Aultrum ID until its owner confirms
  again, so nobody who knew the old password keeps a way in.
- Passwords stay for now. Creating a new organisation still uses email and
  password.
- Aultrum ID goes live first: until it lists Elements, the button can't work.

### D106 — Four privacy limits before a pilot (31 Dec 2026)
- **Staff cases.** Absence, disciplinary and grievance cases are seen only by
  admins and whoever opened them. Every read of a carer's cases goes through
  `visibleCases` (`lib/carer-profile.ts`). Other kinds stay visible to
  coordinators, who need them to plan and supervise.
- **Getting into a home.** Pages say only that access instructions exist. "Show"
  fetches them, and the look goes in the audit log first: if it can't be logged,
  they aren't shown (`lib/access.ts`). Carers still see them for their own
  current visit in the carer app.
- **Servers in London** (`lhr1`, `vercel.json`), next to the database.
- **Old records go by themselves** (`lib/retention.ts`), once a day with the bank
  holidays job, so it doesn't wait for `CRON_SECRET`: chats unused for 90 days
  and what Persona proposed in them, texts after 90 days, files checked but not
  imported after a day, sign-in records and internet addresses after 12 months,
  decisions after 2 years (D91). The privacy notice states these limits; change
  them together.
