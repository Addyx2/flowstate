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
| 3 | ~~Command palette ⌘K and the Assist panel ⌘J~~ — **done** (D27) | Everywhere | Saved chats come with the Assist workspace (#7) |
| 4 | ~~Phone layout~~ — **done** (D28): top bar and menu drawer; add to home screen | App shell | Coordinators use phones on the go |
| 5 | ~~Audit log with CSV export~~ — **done** (D31). Account menu and Settings tabs wait for a second setting | Account → Settings | |
| 6 | ~~Compliance list with expiry dates~~ — **done** (D32): Workforce → Onboarding → Checks and expiry | Workforce | |
| 7 | ~~Assist workspace~~ — **done**: saved chats (D33); automations as Associate's routines, plus directives (D34) | Persona → Assist, Associate | |
| 8 | Pushbots — **started** (D36): fill a shift by text in waves. Office texts, voice, trials and billing later | Persona → Pushbots | |
| 9 | ~~Element screens for Gateway and Peak~~ — **done** (D37) | Elements | Tested against a local Canvas |
| 10 | Billing and payroll — invoices both ways (D38, D40) and a payroll hours export (D41); running payroll (Pleasant's engine) not carried over | Office | D18 step 2 |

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
