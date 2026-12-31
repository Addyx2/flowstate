# Status

_Last updated: 31 Dec 2026 (privacy fixes: D106). Update this page at the end of every session._

## Built (in this repo)

Core (D18 step 1) is built and runs against Postgres with a demo seed.

| Area | Where | State |
|---|---|---|
| Foundation | `prisma/`, `lib/auth.ts`, `lib/audit.ts`, `middleware.ts` | **Done** — sessions, roles (Admin, Coordinator, Carer), lockout, audit log; ported from Pleasant |
| Sign-in with Aultrum ID | `lib/aultrum-id.ts`, `app/api/auth/aultrum/*`, `/.well-known/jwks.json` | **Built; registered in Aultrum ID** (D20, `aultrum-id` branch `claude/flowstate-no-cqc-w3j841`) — live once that's merged and both are deployed |
| Sidebar | `docs/spec/navigation.md`, `lib/navigation.ts` | **Done** — Watchboard on its own at the top (D25), Flowstate / Persona / Elements lists, Account pinned |
| Directory | `/workforce/directory` | **Done** (D62) — carers and coordinators |
| Carer profile | `/workforce/directory/[id]`, `lib/carer-profile.ts`, `scoreShift` in `lib/qualifiers.ts` | **Done** (D62) — Packages, training and checks, cases, comments (per coordinator), requests, praise; next shifts with a green / orange / red readiness light (D63) |
| Onboarding | `/workforce/onboarding`, `/workforce/onboarding/checks` | **Done** — checks and training, ready-to-work gate; Checks and expiry list (D32) |
| Packages | `/packages` (list), `/packages/categories`, `/packages/[id]`, `lib/package-types.ts`, `lib/package-members.ts` | **Done** (D59, D60) — one list with type filters and search, a By category view, one page per Package; six types (care homes, domiciliary, hospices, companionship, supported living, live-in), changeable; care homes' Residents and hospices' Patients (logistics only), with contacts; demo hospice in the seed |
| Teams (Packages) | `/workforce/teams`, `/workforce/teams/[id]` | **Done** — logistics only, team with Rapport, key persons, praise links, pairing feedback |
| Shifts | `/shifts/rotas`, `/open`, `/manage`, `/requests`; `lib/shifts.ts` | **Done** — generate weeks from rotas, explained suggestions, Compliance gate, clash checks |
| Watchboard | `/watchboard` | **Done** — today's visits, late/missed, open, requests, praise, Layer cards |
| Notepads | `/watchboard/notepads`, `lib/notes.ts`, `components/notes.tsx` | **Done** (D61) — yellow notes in a grid, shared with everyone, chosen coordinators or private; a slider of recent notes on the Watchboard |
| Qualifiers | A tab on every Object (D66): carer, Package, shift pages; `lib/qualifiers.ts`, `components/QualifiersTab.tsx` | **Done** — Competence, Compliance, Shift Readiness, Rapport v0 (D17); readiness and Rapport shown as levels with icons |
| Links | `/account/links`, `/l/[token]`, `lib/links.ts` | **Done** — praise, shift request (agency answers), carer invite (needs Aultrum ID) |
| Carer API v1 | `app/api/carer/v1/*`, `lib/carer/*` | **Done** — matches the shared contract; Flowstate is an Aultrum app connector (D20) |
| Assist | floating panel (⌘J), Recent Assists at `/persona/assist`, `lib/assist.ts`, `lib/assist-chats.ts`, `app/api/assist` | **Done** — needs `ANTHROPIC_API_KEY`; proposals wait for confirmation; saved chats (D33); the panel switches to Associate (D71) |
| Phone layout | `components/AppSidebar.tsx`, `app/manifest.ts` | **Done** (D28) — top bar and menu drawer below laptop width; add to home screen |
| Sidebar | `components/AppSidebar.tsx`, `lib/sidebar.ts` | **Done** (D55) — icons only by default with fly-outs; Expand at the top (or ⌘\) lists categories folded, click to show pages (D57) |
| Search and Assist panel | `components/CommandPalette.tsx`, `components/assist/*`, `app/(app)/search` | **Done** (D27) — ⌘K search and go, ⌘J Assist beside any page |
| Organisation | `/account/organisation`, `lib/password.ts`, `/login/set-password` | **Done** (D22) — add people, roles, remove access, set-password links |
| Decision log | `/account/settings/decisions`, `lib/decisions.ts` | **Done** (D91, D92) — recorded on every booking; what it teaches is on Memory (D95) |
| Cover plans and undo | `/persona/cover`, `lib/cover.ts`, `lib/undo.ts` | **Done** (D94) |
| Efficiency library | `lib/determinants.ts`, `lib/jobs.ts`, `lib/investigate.ts`, `lib/look-ahead.ts`, `lib/efficiency.ts` | **Done** (D98) — eight determinants used in suggestions, cover plans, Cases, Persona home, Qualifiers and every answer |
| Memory and learning | `/persona/memory`, `lib/memory.ts`, `lib/learning.ts` | **Done** (D95) |
| Ethics and Character | `/persona/behaviour`, `lib/character.ts` | **Done** (D96) — `npm run evals` hasn't been run on a real AI yet |
| Test problems | `evals/` | **Done** (D97) — draft answers, need correcting by coordinators |
| Audit log | `/account/settings/audit`, `lib/audit-format.ts` | **Done** (D31) — filter by area, pages, CSV export |
| Integrations | `/account/integrations`, `lib/integrations/*` | **Done** (D26) — catalog (live / by file / planned), bank holidays from GOV.UK |
| Import | `/account/import`, `lib/import.ts`, `lib/import-run.ts` | **Done** (D24) — carers, Packages, visits from CSV; preview first; care columns stripped |
| Associate | `/persona` (home: ask + Care today, D71), `/persona/c/[id]`, `lib/care-today.ts`, Routines and watches at `/persona/associate`, `lib/associate.ts`, `lib/schedule.ts`, `app/api/cron/associate` | **Done** (D34) — routines, rules and watches; runs every 15 minutes by Vercel Cron (D99); needs `CRON_SECRET` on Vercel |
| Cases | `/cases`, `lib/cases.ts`, `lib/case-kinds.ts` | **Done** (D72) — report, steps, timeline, four stages, owner and severity; Associate reads and proposes changes; demo cases seeded |
| Rounds | `/persona/rounds`, `lib/rounds.ts`, `lib/objects.ts`, `components/assist/ObjectPicker.tsx` | **Done** (D73, D74, D76) — history of what Associate did (changes, routine runs, watches, tasks); tasks to tick off and what's running beside it; Add button in the ask box; Persona side panel, on phones too |
| Pushbots | `/persona/pushbots`, `lib/pushbots.ts`, `lib/sms.ts`, `app/api/webhooks/pushbot/[id]` | **Built** (D36, D81) — shifts filled in waves, reminders, texts from the office with answers back to whoever wrote, numbers bought through Twilio. Tested against a stand-in; needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and Twilio's approved UK mobile bundle to really send |
| AI providers | `lib/ai` | **Built** (D78) — Claude by default; OpenAI and Gemini tested against stand-ins only |
| Actions | `lib/actions` | **Done** (D79) — shared by forms and Assist |
| Inbox and setup steps | `/watchboard/inbox`, `lib/inbox.ts`, `lib/setup.ts` | **Done** (D82) |
| Demo per admin | `lib/demo`, `components/DemoBar.tsx` | **Done** (D84) |
| Office → Invoice (to councils and clients) | `/office/invoices`, `lib/invoices.ts` | **Done** (D38) — drafts per contract per cycle (D75), or per Package per month at its own rate, from completed visits; issue, paid, void; print/PDF and CSV |
| Supply → Request, Manage | `/supply/*`, `lib/supply.ts` | **Done** (D39) — Preferred Supply List; ask agencies by link; confirm a worker (agency confirms their checks); hours after the visit |
| Office → Payers and contracts | `/office/payers`, `/office/payers/rate-cards`, `lib/rates.ts`, `lib/funding.ts` | **Done** (D75) — payers, rate cards (weekday/weekend/bank holiday, minimum, rounding, visit fee), contracts with weekly commissioned hours and split funding; invoices per contract per cycle; Funding on each Package; unfunded visits in Care today and Associate. Open: NHS number / council client ID on invoices |
| Office → Invoice (from supply agencies) | `/office/invoices/suppliers`, `lib/supplier-invoices.ts` | **Done** (D40) — record, check against confirmed hours and agreed rate, approve / query / paid |
| Office → Payroll (hours export) | `/office/payroll`, `lib/payroll.ts` | **Done** (D41) — carers' planned and actual hours per period, weekday/weekend/bank holiday, CSVs; flags unfinished visits |
| Office → Bid | `/office/bids`, `lib/bids.ts` | **Done** (D42) — referrals entered by hand (logistics only), attainability per call slot, bid / won / lost, won → Package |
| Supply from Pleasant agencies | Supply → Request links to Aultrum Workspace Supply | **Linked** (D43); inside Flowstate waits on a decision (D43) |
| Commissioner connections for Bid | — | Waiting on which systems (D42) |
| Elements add-on | `/elements/*`, `lib/elements*.ts`, `app/api/webhooks/elements`, `app/api/elements/actions` (D83; Canvas doesn't call it yet) | **Hidden for the pilot** (D54: `NEXT_PUBLIC_ELEMENTS_ON=1` shows them). **Done** (D37) — switch Gateway and Peak on; their screens, events both ways; Flowstate connected in Canvas (3 Dec 2026) |
| Peak (in Canvas) | `lib/elements-sync.ts`, `lib/carer/screens.ts`, `spec/peak.md` | **Built** (D44–D50) — Chorals (never expire, move with the carer), Passionboard, recognition, praise, Milestones, Gems, Cashbacks with a provider-neutral card-linking connection; the Peak CV (D51); Flowstate sends visits, pick-ups, checks, praise; carer app's Peak screen. Flowstate connected and trusted in Canvas (3 Dec 2026) |
| Honor, Roadmap | `app/honor/*`, `/roadmap` | Old mock-ups, not in the sidebar |
| Plan, Persona Credits and usage limits | `/account/credits`, `lib/billing.ts`, `lib/credits.ts` | **Done** (D65, D77) — Pushbot texts and Assist spend Aultrum ID Allowance credits; daily limits; needs Aultrum ID's `claude/flowstate-allowance` branch merged and deployed to be charged |
| Preferred carer gender | `lib/gender.ts`, Package page, carer profile | **Done** (D64) — Packages and residents/patients prefer a female or male carer; suggestions and readiness respect it |
| Privacy limits | `lib/retention.ts`, `lib/access.ts`, `visibleCases` in `lib/carer-profile.ts`, `components/ShowAccess.tsx` | **Done** (D106) — daily clean-up, logged looks at home access, private staff cases, servers in London |
| Design system | `docs/design/system.md`, `app/globals.css`, `components/ui.tsx`, `lib/design.test.ts` | **Done** (D100) — one spacing scale, six text sizes, shared controls, checked by a test |
| Tests and CI | `lib/*.test.ts`, `.github/workflows/ci.yml` | 233 tests, including checks, Rapport, readiness, the carer contract, Assist's loop, credits and limits |

## Deployed

- **Preview** (this branch): https://flowstate-git-claude-flowstate-no-cqc-w3j841-aultrum-dev.vercel.app
  — behind Vercel login (team `aultrum-dev`); demo sign-ins shown on the login page.
- **Databases:** Neon `flowstate-db` for Production and `flowstate-preview-db`
  for Preview and Development (both free plan, London `lhr1`) — D23. Builds migrate over the direct connection and seed
  demo data only into an empty database (`vercel.json`).
- **Reset demo:** GitHub → Actions → *Reset demo* → Run workflow (type `reset demo`) replaces only the demo organisation (`admin@flowstate.demo`) with fresh data; other organisations are untouched. Needs repository secrets `PRODUCTION_DATABASE_URL` / `PREVIEW_DATABASE_URL` (Neon direct connection). Locally: `RESET_DEMO=1 npm run db:seed`.
- **Neon compute:** the free plan's monthly allowance runs out if the database never sleeps. Uptime touches it hourly (D35); the Associate scheduler (Vercel Cron every 15 minutes; it only reaches the database once `CRON_SECRET` is set) wakes it each time, so move `flowstate-db` to a paid plan before turning that on or when the pilot starts.
- `ANTHROPIC_API_KEY` on Vercel may be empty: Assist says "isn't set up" until a key is added.

## Next

Built and on `main` (`flowstate.aultrum.co.uk`). Before real agencies use it:

1. **In Canvas (founder):** ~~connect Flowstate by key and trust it under
   Aultrum → Aultrum ID, then switch Peak on in Elements~~ — done 3 Dec 2026.
   Checked live: coordinators and carers both see Peak.
2. **Shared demo sign-in** is closed in production (D86); admins use Demo in the sidebar.
   **Infrastructure:** Vercel Pro on the `aultrum-dev` team (required to deploy: on 29 Dec 2026 it still refused the 15-minute job, D99, and accepted the same code with a daily one); check production `DATABASE_URL` is Neon's pooled address (builds already use the direct one).
   **Settings on Vercel:** `ANTHROPIC_API_KEY` (Assist), `CRON_SECRET` and
   `APP_URL` (Associate), Twilio (Pushbots), `RESEND_API_KEY` (email),
   `SIGNUP_CODE`.
3. **Neon:** move `flowstate-db` to a paid plan before the scheduler or a pilot.
4. **Cashback provider:** choose one; connecting it is console setup in Canvas.
5. **Aultrum ID:** merge and deploy `claude/flowstate-allowance` so Flowstate's
   credit spends are recognised (D65); approve the draft prices. Optional
   limits: `FLOWSTATE_LIMIT_ASSIST_PER_PERSON`, `FLOWSTATE_LIMIT_ASSIST_PER_ORG`,
   `FLOWSTATE_LIMIT_TEXTS_PER_ORG`.
6. **Stripe in Aultrum ID** turns billing on; until then nothing is charged.
7. **Designs** (D11) refine the screens as they arrive in `docs/design/`.

## Open questions

- **Pleasant inside Flowstate's Supply (D43):** link Flowstate organisations to Workspace organisations so Flowstate can request Pleasant staff for them? Changes who Pleasant trusts; founder's call.

- ~~Peak's leaderboard~~: resolved in Peak step 1 (no ranking or balances for managers); the Passionboard ranks goal progress only (D47).

- ~~Pushbots: who pays for texts~~: credits from the Aultrum ID Allowance (D65). Aultrum's Twilio account serves every organisation (D69).


- Discharge coordination (D60): how Pushbots should reach care agencies for a discharge (text, email, a shared request link like Supply's) and who sends the request (the hospital's discharge team, the council's brokerage, or the provider). Not built; founder to decide.
- ~~Residents / Patients (D59): add preferred carer gender?~~ Yes (D64).
- ~~Persona: how watches notify~~: in Flowstate always, plus email and text chosen per organisation (D70).
- Links: v1 link kinds; can links be forwarded (`spec/links.md`).
- Account pinned under every list, or Flowstate list only (`spec/navigation.md`).

- Sidebar: two remaining questions in `spec/navigation.md` (which commissioner APIs Bid connects to first; keep/remove `/roadmap` and `/honor`).

- ~~Honor~~: folds into Peak (D44). Peak's own open questions are in `spec/peak.md`.
- Design deliverables still missing: tokens as JSON, component library, real
  screens, clickable prototypes. Wireframes still show expiring training on the
  Dashboard — align with v1 scope.

## Session log

| Date | Tool | Branch | Summary |
|---|---|---|---|
| 31 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D106 is live: checked that the app runs in `lhr1` and that the daily clean-up ran without errors. Left: set `CRON_SECRET` on Vercel, which also closes the daily job's address to everyone but Vercel Cron |
| 31 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D106: absence, disciplinary and grievance cases limited to admins and whoever opened them; home access shown on request and logged; servers set to London; daily clean-up of old records. Left: no button yet to delete an organisation or carer, or to download a person's data |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Sign-in and "Link your Aultrum ID" share one password check (`lib/password-check.ts`): wrong guesses lock the account on both, and the closed shared demo can't be opened through Aultrum ID either (D86) |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841`, Canvas `claude/gateway-calls`, Aultrum ID `claude/canvas-sign-in` | D105: Aultrum ID sign-in for Elements, built and tested against the real Aultrum ID running locally. Live on both (Aultrum ID `8cb4f15`, Canvas `fdc8496`). Left: a sign-in with a real account |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Canvas, live: Gateway can reach Claude through Vercel's AI Gateway (D104), off until its key is added. Checked live settings: Flowstate has no `RESEND_API_KEY` (no email) or `CRON_SECRET` (the 15-minute job is refused); Canvas and Aultrum ID have no `RESEND_API_KEY`; Canvas signs in with its own passwords, not Aultrum ID |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Canvas, live: Gateway always uses a number Aultrum buys (own-Twilio option removed, nobody used it); a text about danger is answered with 999 even with no credits |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Gateway's new phone calls (D103) are live in Canvas, every organisation on office only. Canvas's live site is built from `claude/gallant-euler-8ebpup`, not `main`; keep both in step. Left: phone, Claude and OpenAI keys, a real test call, privacy notice |
| 30 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Gateway's phone calls rebuilt in Canvas with GPT-Live, off by default and not live yet; no Flowstate code changed (D103). Left: a real test call, OpenAI set-up, privacy notice |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Open models through Vercel's AI Gateway, with privacy rules on every request (D101) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Nine models compared on the behaviour problems: the gateway answers with Claude Haiku, and 999 comes first in code (D102) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | One design spec from Apple HIG and five other systems, applied to every page and component; wrong addresses show a page instead of an error (D100) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Associate's scheduled jobs moved from GitHub Actions to Vercel Cron (D99) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Efficiency rebuilt as background knowledge: determinants by class, drawn on by job type; skill mix and ethnic barriers added; its page removed (D98) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Persona: Efficiency with empathy, Ethics and Character, cover plans, undo, memory, learning, chat controls, test problems (D93–D97) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Decision log: who was suggested, chosen, why, how it went (D91); its page is in admin settings (D92) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Texts to carers offered on Open and Manage as well (D90) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | After a shift changes on the rota, a text is ready to send to each carer affected (D89) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Shifts can be moved: change the time in the side panel, or drag on the rota (D88) |
| 29 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Rotas rebuilt as a calendar: week, day timeline, repeating week, side panel (D87) |
| 28 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Shared demo sign-in closed in production (D86) |
| 28 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Shared demo sign-in kept in production (D85); released to `main`. The founder is making the repository private in GitHub |
| 28 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Tenurage patterns ported: AI providers (D78), action registry and UK times (D79), spend guard (D80), texting rules, reminders and numbers (D81), inbox and setup steps (D82), Gateway action endpoint (D83), a demo per admin (D84); Elements → Elements add-on |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D77: Plan and credits page (plans, active carers, Increased Allowance, Persona Credits top-ups); daily carer report to Aultrum ID. Needs Aultrum ID's `claude/flowstate-allowance` branch live, then Stripe |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D76: Persona simplified — one ask box with Add, "Needs you today" in the first screen, Persona panel on phones, full-page chats, tickable tasks on Rounds, clearer Routines and watches; unsent messages are kept |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D75: Payers and contracts — payers, rate cards, contracts with commissioned hours and split funding; invoices per contract per cycle (weekly, four-weekly, monthly); Package funding card; unfunded visits in Care today and Associate; demo reset now clears invoices first |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D74: Rounds becomes the history of Associate's work (RoundEntry); Persona side panel like Claude (Rounds, Recents, folded Recent Assists); care-partner line moved to marketing |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D73: Rounds — tasks, routines and close watches on any object; object picker in Associate's ask box; visit-not-checked-in watch; seeded demo rounds |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D72: Cases — incidents from report to resolution (attendance to medication, no clinical detail), steps and timeline, Associate tools, Care today, seeded demo cases |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D71: Persona reworked — `/persona` is Associate ("How can I help you today?" + Care today), Assist is the float with an Associate switch, Recent Assists linked |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D69–D70: one Twilio account for all; links forwardable; `/roadmap` and `/honor` removed; alert channels per organisation and a mobile for alert texts |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D68: Qualifiers tab rebuilt as one quiet card — summary, shift dots, fix/check points with an action, Rapport row |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D66: Objects and Qualifiers — Qualifiers tab on every carer, Package and shift page; readiness and Rapport levels with icons. D67: Assist on Sonnet 5.6, routines on Haiku 5.5, with caching |
| 24 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D64: preferred carer gender; D65: Pushbot texts and Assist spend Allowance credits with daily limits, Account → Credits |
| 6 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D63: readiness shown as green / orange / red lights with icons, no score |
| 6 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D62: Directory is carers and coordinators; carer profile with cases, comments, training and next shifts with a readiness score |
| 6 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D61: Notepads — coordinators' shared notes (grid page and Watchboard slider) |
| 6 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Seed can replace only the demo organisation (`RESET_DEMO=1`) and refuses to wipe production; *Reset demo* workflow |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D60: Packages as one list (type is a feature, changeable) plus a By category view |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D59: Packages category — a page per type, Residents (care homes) and Patients (hospices), logistics only |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D58: names under the icon sidebar's icons |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D57: expanded sidebar lists categories folded (icon and name), click to show pages; Expand button at the top of the icon sidebar |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D56: polish pass — one primary button per screen, Remove on hover, charts mark today and not-yet-generated days, tabular numbers, sidebar mark |
| 5 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D55: sidebar folds to icons by default with fly-outs (like Pleasant); expand with ⌘\; categories fold in the wide sidebar |
| 4 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D54: Gateway and Peak hidden for the pilot (sidebar, pages, carer app, Watchboard, events); same in Pleasant. Pilot to-do lists in Notion (Hybrid Projects) |
| 4 Dec 2026 | Claude Code (cloud) | — | Every Claude Code session in this log copied to the Aultrum Dev Agents Sessions events log (Notion); Canvas beta labels released to main (PR32, PR33) |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-beta`, `claude/flowstate-no-cqc-w3j841` | D53: Peak's Canvas labels say beta instead of prototype |
| 3 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D52: Flowstate labelled beta instead of prototype (sidebar, sign-in page, README, AGENTS.md, product.md) |
| 3 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Founder connected Flowstate in live Canvas by key, trusted it for Aultrum ID and switched Peak on; Peak checked live for coordinators and carers |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-cv`, `claude/flowstate-no-cqc-w3j841` | D51 Peak CV in Canvas: the carer's own CV from verified work across employers; share, download, delete; never care records or co-workers' notes |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/cashback-provider`, `claude/flowstate-no-cqc-w3j841` | D50: provider-neutral cashback provider connection in Canvas (Link a card, signed purchase reports); Canvas PR26 and Aultrum ID PR19 released to main |
| 3 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841`, Canvas `claude/peak-carer-app`, Aultrum ID `claude/peak-chorals-copy` | Carer app Peak: Flowstate serves the carer's own Canvas Peak screen; default-rewards fix in Canvas; carer app wording in Chorals |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-chorals-travel`, `claude/flowstate-no-cqc-w3j841` | D49: Chorals move with the carer by Aultrum ID; cash-outs only from Chorals earned with that employer; Flowstate sends Aultrum IDs |
| 3 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D48: Chorals never expire and move with the carer (not built; needs Aultrum ID in Peak) |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-passionboard`, `claude/flowstate-no-cqc-w3j841` | D47 Passionboard: goal leaderboards in Canvas; Flowstate sends open-shift pick-ups to Peak |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-milestones`, `claude/flowstate-no-cqc-w3j841` | Peak Milestones in Canvas; Flowstate sends start dates and checks to Peak and drops the Package name from visit events (D46); Cashbacks released to Canvas main |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-cashbacks`, `claude/flowstate-no-cqc-w3j841` | Peak Cashbacks in Canvas (flat rate, nothing to claim, staff record purchases until a provider is connected); Gems released to Canvas main |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-gems`, `claude/flowstate-no-cqc-w3j841` | Peak Gems in Canvas (traded for Chorals or issued outright); Recognition released to Canvas main; Flowstate describes Gem events |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-step-3` | Peak Co-worker Recognition in Canvas: anyone recognises anyone, no limit, not themselves; 10 Chorals by default (`spec/peak.md`) |
| 3 Dec 2026 | Claude Code (cloud) | Canvas `claude/peak-step-1` | Peak step 1 in Canvas: no leaderboard or balances for managers; points renamed Chorals. Recognition: no limits |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` → `main` | D45: Peak in Canvas, step by step; answers on co-worker recognition, Chorals, Cashbacks, Gems; Peak CV later |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D44: Peak defined (Chorals, Passionboard, co-worker recognition, praise, milestones, Peak CV, Cashbacks, Gems); `spec/peak.md`; Honor folds into Peak |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D43: Pleasant agencies via Aultrum Workspace Supply (linked); in-Flowstate version waits on a decision |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D42: Bid — referrals by hand, attainability per call slot, won → Package |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D41: payroll hours export (planned/actual, weekday/weekend/bank holiday, CSVs) |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D40: invoices from supply agencies checked against confirmed hours and agreed rates |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D39: Supply — Preferred Supply List, asking agencies by link, booking agency workers (SUPPLIED), hours after the visit |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D38: Office/Supply plan; invoices to councils and clients from Packages; app chrome hidden when printing |
| 2 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D37: Element screens for Gateway and Peak, events both ways; tested against local Canvas |
| 1 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D36: Pushbots — fill a shift by text in waves; signed Twilio replies; 999 on any emergency-like text |
| 1 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Fixed two saved-chat tests that broke other tests running alongside (CI failure on main) |
| 1 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D35: uptime checks the database hourly, not every 10 minutes, so Neon can sleep |
| 1 Dec 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D34: Associate — routines (scheduled, read-only, saved as chats), rules, watches; 15-minute scheduler workflow |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D33: saved Assist chats (server-held history, private, 90 days); fixed a test that deleted other tests' records mid-run |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D32: Checks and expiry list; fixed renewed checks still showing as expired in some places (`bestCheck`) |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D31: audit log screen (Account → Settings), area filters, CSV export |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D30: Qualifiers out of Persona; full page moved to `/watchboard/qualifiers` |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` → `main` | D29: sidebar categories carry the icons, pages indented under them; Assist motion while working. Phone layout (D28) to main |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D28: phone layout (top bar, menu drawer, no sideways scrolling on any page), home-screen icons |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D27: ⌘K command palette (search carers, Packages, key persons; pages; ask Assist) and ⌘J Assist panel on every page |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Integrations page (D26): catalog from Pleasant, care-records systems by file, GOV.UK bank holidays with daily cron |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D25: Watchboard pinned on its own at the top of the sidebar |
| 27 Aug – 1 Oct 2026 | — | `main` | Scaffold: Next.js app, voice webhook, Honor module, add-ons sidebar |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Import wizard (D24) from Pleasant: carers, Packages, visits; care columns stripped before holding |
| 29 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Section 1 (D23): separate DBs, gated signup wizard from Pleasant, email, rate limits, uptime, backups, two-step; `spec/from-pleasant.md` |
| 27 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` → `main` | Organisation page (D22): team, roles, set-password links for Aultrum ID linking |
| 27 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` → `main` | Redesign (D21): warm editorial look, new Watchboard charts; merged to main |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Deployed preview on Vercel with a new Neon database (London); fresh AUTH_SECRET |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D20: registered Flowstate in Aultrum ID (aultrum-id branch); postcodes.io kept; praise only for involved parties |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Built Core (D19): Prisma foundation, Workforce, Shifts, Watchboard + Qualifiers, Links, Carer API v1, Assist; tests and CI |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D18: build order (Core → Office + Supply → Associate); Admin → Office; Gateway via API only |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D17: all Rapport signals + travel distance in v1; Rapport v0 = explainable rules over recorded events |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D16: Rapport as pattern recognition; candidate signals and rules in `spec/persona.md` |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | D15: four Layers, per-user directives, `spec/links.md`; sidebar toggle Flowstate / Persona / Elements |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Persona section (D14): Assist, Pushbots, Qualifiers, Associate; Qualifier cards on Watchboard; `spec/persona.md` |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Sidebar answers recorded (D13): Package = care receiver or care home; Elements (Gateway, Peak) and Account sections; add-ons moved to `/elements` |
| 26 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Sidebar structure (D12): spec, `lib/navigation.ts`, placeholders; Dashboard → Watchboard |
| 25 Nov 2026 | Claude Code (cloud) | `claude/flowstate-no-cqc-w3j841` | Recorded D10 (shared carer app) and D11 (design first); added `docs/design/` intake. Earlier: removed CQC claims; added `lib/features.ts` + `/roadmap`; voice agent 999/111 routing; created `AGENTS.md` and `docs/` |
