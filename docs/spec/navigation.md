# Spec — coordinator sidebar

_Source: 26 Nov 2026 (D12–D18). Code: `lib/navigation.ts` renders this; if
they differ, this file wins._

Carers don't see this: they use the Aultrum carer app (D10).

## Three lists, side by side

Each category (Workforce, Packages, Shifts, Supply, Office, Persona, Elements
add-on, Account) shows its icon; its pages sit under it, indented, without icons (D29).

**Watchboard** stands on its own at the top of the sidebar, above the toggle,
so it's one click away whichever list is open (D25). A toggle below it
switches between three lists: **Flowstate · Persona · Elements add-on**. The sidebar
opens on the list the current page belongs to, otherwise the last one used.
**Account** is pinned at the bottom under every list.

On laptops and up the sidebar shows **icons only by default** (D55), every list at once with fly-outs; expanding it (⌘\) shows these lists, and each category folds.

On phones and tablets (narrower than a laptop) the sidebar becomes a dark top
bar with Search and a menu; the menu opens the same lists in a drawer (D28).

On every page: **⌘K / Ctrl K** (or *Search…* at the top of the sidebar) finds
carers, Packages and key persons, jumps to any page the person may open, or
asks Assist; **⌘J / Ctrl J** (or the Assist button, bottom right) opens Assist
beside the page (D27).

### Watchboard (pinned, top)

| Route | Purpose |
|---|---|
| `/watchboard` | The important parts of every feature in one view, including the **Qualifiers as sliding cards** (`spec/persona.md`) and a slider of recent notes (D61) |
| `/watchboard/qualifiers` | Redirects to the Watchboard's Layer cards: Qualifiers are a tab on every Object (D66) |
| `/watchboard/notepads` | **Notepads** (D61): coordinators' notes in a grid, shared with everyone, chosen people or private. The Watchboard shows recent ones in a slider with "Open all notes" |

### Flowstate

| Section | Item | Route | Purpose |
|---|---|---|---|
| **Workforce** | Onboarding | `/workforce/onboarding` (tabs: New carers; Checks and expiry at `/workforce/onboarding/checks`, D32) | Bring new carers in: application → checks (right to work, DBS, references, training) → ready to work. _Wording not yet confirmed_ |
| | Directory | `/workforce/directory`; a carer's profile at `/workforce/directory/<id>` | Carers and coordinators (D62). A carer's profile: Packages, training, cases, comments, next shifts with readiness |
| | Teams | `/workforce/teams` | The care team around each **Package**. A Package is a care receiver **or** a care home |
| **Packages** (D59, D60) | All packages | `/packages` (filter `?type=<slug>`, search `?q=`); one Package at `/packages/<id>` | Every Package in one list; its type is a column and can be changed. Care homes have **Residents**, hospices **Patients**: logistics only |
| | By category | `/packages/categories` | The same Packages grouped by type, with counts |
| **Shifts** | Rotas | `/shifts/rotas` | A calendar of shifts by week or day, and the week that repeats (D87). _Wording not yet confirmed_ |
| | Open | `/shifts/open` | Shifts nobody is booked on yet. _Wording not yet confirmed_ |
| | Manage | `/shifts/manage` | All shifts: create, change, cancel. _Wording not yet confirmed_ |
| | Request | `/shifts/requests` | Requests from carers: shifts they want, swaps, time off |
| **Supply** | Request | `/supply/request` | Request workforce from agencies on **Pleasant** (Supply API) and from the provider's own **Preferred Supply List** |
| | Manage | `/supply/manage` | Requests made, agency workers booked, their timesheets |
| **Office** | Payroll | `/office/payroll` | Pay the agency's own carers |
| | Invoice | `/office/invoices` | **Two directions:** (1) invoices *from* supply agencies; (2) invoices *to* councils and clients, generated from Packages |
| | Bid | `/office/bids` | Bid for hospital-discharge packages. Connects to commissioners' systems and shows **what's attainable** with the agency's carers, area and hours |

### Persona — the AI functions (`spec/persona.md`)

| Item | Route | Purpose |
|---|---|---|
| Assist | `/persona/assist` | AI assistant that answers and does work, with confirmation |
| Efficiency | `/persona/efficiency` | How care is going beyond the Layers, empathy included (D93) |
| Memory | `/persona/memory` | What the office has told Persona, and what its decisions suggest (D95) |
| Pushbots | `/persona/pushbots` | The agency's texting bot for carers and office staff |
| Associate | `/persona/associate` | Routines, each user's directives, and qualifying Packages or workforces |

### Elements add-on — runs on Canvas

_Hidden while the pilot runs (D54): set `NEXT_PUBLIC_ELEMENTS_ON=1` to show this list._

| Item | Route | Purpose |
|---|---|---|
| Gateway reception | `/elements/gateway` | The AI reception: calls, texts and web chat. Built in Canvas; Flowstate only connects to it by API |
| Peak | `/elements/peak` | Recognition and rewards; its praise feeds the Rapport layer |

`/elements` is the hub for all Elements add-ons.

### Account (pinned)

| Item | Route | Purpose |
|---|---|---|
| Settings | `/account/settings` → `/account/settings/audit` | The audit log (D31) and Decisions (`/account/settings/decisions`, D92), as tabs |
| Integrations | `/account/integrations` | How Flowstate connects with other systems: live, by file (through Import) or planned (D26) |
| Organisation | `/account/organisation` | The organisation's details, team and roles |
| Links | `/account/links` | Manage everything published as a link (`spec/links.md`) |
| Import | `/account/import` | Carers, Packages and visits from spreadsheets or other systems' exports, checked before anything is saved (D24) |

## Rules

- Office and Account are for admins only; the rest for coordinators and admins.
- Every page not yet built shows its purpose and "Not built yet", never a 404.
- **Packages and the care-record line:** a Package (care receiver or care home)
  holds logistics only — address, visit times, team, access instructions,
  funding body for invoicing. Never needs, conditions or care plans (`scope.md`).
- **Bid:** discharge referrals often carry health details. Bid stores and shows
  logistics only (area, hours, visits a day, start date, funding body). Clinical
  detail stays in the commissioner's system.
- **Invoices from Packages** use hours and rates only, never care detail.

## Open questions

1. Which commissioner systems does Bid connect to first (a council brokerage portal, an NHS trust, a named system)? Until then referrals are entered by hand (D42).
2. ~~`/roadmap` and `/honor`~~: removed (D69).
3. Account is pinned under all three lists — or should it live inside the Flowstate list only?
