# Spec — what to carry over from Pleasant

Pleasant already has working screens and building blocks Flowstate needs. We
carry them over and restyle them with Flowstate's tokens (D21) — no
redesigning from scratch. Each item says what it is in Pleasant and where it
goes in Flowstate.

## Already carried over

Sessions and roles, Aultrum ID sign-in, the Carer API and shared contract,
Assist's confirm-before-change pattern, the onboarding wizard (`/signup`), the
CSV reader (`lib/csv.ts`), email (`lib/email.ts`), the backup script.

## Next, in order

| # | Pleasant | Flowstate | Notes |
|---|---|---|---|
| 1 | Integrations page and catalog — **done** (D26); the encrypted credentials store comes with the first integration that needs keys | Account → Integrations | See "Integrations" below |
| 2 | ~~Import wizard~~ — **done** (D24) | Account → Import | Carers, Packages, visits |
| 3 | Command palette ⌘K and the Assist panel ⌘J on every page (`components/CommandPalette.tsx`, `components/assist/*`) | Everywhere | Assist already exists as a page |
| 4 | Phone layout: `SidebarShell`, `MobileHeader`, `InstallAppButton` | App shell | Coordinators use phones on the go |
| 5 | Account menu; Settings tabs; audit log with CSV export (`app/(app)/settings/audit`) | Account → Settings | The audit log is recorded already, with no screen |
| 6 | Compliance list with expiry dates (`app/(app)/compliance`) | Workforce | Complements the Compliance layer |
| 7 | Assist workspace: saved chats, automations, connections (`app/(app)/persona/assist/*`) | Persona → Assist, Associate | Routines = automations |
| 8 | Pushbots pages (`app/(app)/persona/pushbots/*`) | Persona → Pushbots | |
| 9 | Element screens for Gateway and Peak (`components/ElementScreen.tsx`, `lib/elements.ts`) | Elements | Embeds from Canvas |
| 10 | Billing and payroll (`app/(app)/billing`, `payroll`) | Office | D18 step 2 |

## Integrations

Pleasant's catalog shows each integration as live or planned, so the page
never claims a connection that doesn't exist. Credentials are stored
encrypted per organisation.

| Integration | Category | In Pleasant | For Flowstate |
|---|---|---|---|
| UK bank holidays (GOV.UK) | Reference data | Live | **Live** (D26): daily refresh, marked on Shifts → Manage |
| Postcode lookup | Reference data | Planned | **Live** (postcodes.io) |
| Xero | Accounting | Live (OAuth) | Carry over with Office → Invoice |
| QuickBooks, Sage | Accounting | Planned | Planned |
| Own Twilio number | Messaging | Live | With Pushbots |
| WhatsApp Business | Messaging | Planned | Planned |
| DBS Update Service | Compliance checks | Planned | Planned: feeds the Compliance layer |
| Digital right to work | Compliance checks | Planned | Planned |
| HMRC RTI, pensions | Payroll | Planned | With Office → Payroll |
| **Care-records systems** (Birdie, PASS, Access, Nourish, CareLineLive) | **New in Flowstate** | — | **By file today** through Import (D24). A direct connection (visit schedules in, check-ins out; logistics only, never care notes) needs each supplier's partner agreement |
