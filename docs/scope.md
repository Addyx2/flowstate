# Scope — the CQC / care-record line

CQC regulates **care providers**, not software. Flowstate's customers are
providers; Flowstate itself stays outside care-record rules by **never holding a
person's care record**. Digital social care records have their own NHS England
data standard and an Assured Supplier List — Flowstate is not one.

## Feature by feature

| Feature | Care-record rules? | Notes |
|---|---|---|
| Shifts / rota | No | Workforce scheduling |
| Directory (staff, contacts) | No | Personal data under UK GDPR, not care data |
| Praise (praise links, Peak) | No | About the carer. Seen only by the carer praised and coordinators (D20). Families are asked not to include health details; Rapport uses only who, where and that praise was given |
| Peak (recognition, rewards) | No | Anything that pays out money early would be a financial-regulation question instead |
| Teammates profile, Aultrum ID | No | Staff data. A download of a carer's own data isn't built yet |
| Carer cases and comments (D62) | No, while about the carer's work | HR records under UK GDPR. No health details of the people they support; absences hold dates and type, no medical detail. Absence, disciplinary and grievance cases are seen only by admins and whoever opened them (D106) |
| Cases — incidents (D72) | No, while about coordination | Who, when, which visit, owner, steps, outcome. Medication and other clinical incidents are tracked as *that* they happened and how they were followed up; the clinical detail stays in the care-records system and the Case holds its reference. The forms say so |
| Decision log (D91) | No | Staff data under UK GDPR: suggestions, the choice, a reason from a fixed list, the outcome. No free text |
| Memory notes (D95) | No | How the office works. Checked for care words before saving |
| Efficiency library (D98) | No | Times, people, training, languages and what was said about carers. Never health, needs or outcomes |
| Languages (D98) | No | A language the person asked for, and languages carers told us. Never ethnicity, race, religion or nationality |
| Answers marked wrong (D97) | No | The question and answer, for the organisation's admins |
| Notepads (coordinators' notes, D61) | **Careful** | Office logistics only ("ring the council", "cover Friday"). How someone receiving care is = care record; the form says so |
| Teams messages, handover notes (v1.5) | **Careful** | "Running late", "cover needed" = fine. How someone is (meds, falls, mood) = care record |
| Package | **Depends on content** | Logistics (address, visit times, carers, access instructions) = outside. Care plan, needs, conditions = inside |
| Residents (care homes), Patients (hospices) | No, while fields stay logistics | Name or initials, room/bed, unit/ward, dates in and out, language, preferred carer gender (D64, no reason stored), their contacts (D59). Adding anything about health, needs or medication crosses the line |
| Visit check-in/out (v2) | No | Call monitoring; useful inspection evidence for the agency |
| Care notes (Later) | **Yes — out of scope** | This is the line |

## Imports

Imported files have care-record columns removed before they are read or
stored (D24). Never add a column to the import that would carry care detail.

## Still applies

- ICO registration and UK GDPR.
- Key-safe codes and addresses are sensitive: restrict, audit-log, never put in notifications.
- Matching and Early Rota rules must be explainable, with human review.
- Copy: say "helps you see late and missed visits", never "makes you CQC compliant".
- Before real customer data goes in: get data-protection legal advice.

## How to use this page

Adding a field or screen? Ask: *does this describe the person receiving care —
their health, needs, condition, medication or how they are?* If yes, it doesn't
go in Flowstate. If unsure, stop and add an open question to `status.md`.
