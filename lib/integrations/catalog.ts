// Every connection Flowstate has or plans, carried over from Pleasant's
// catalog and adapted. Each says honestly how it works today, so the
// Integrations page never claims a connection that doesn't exist:
//   live    — working now
//   file    — no direct connection yet; its export comes in through Import
//   planned — on the roadmap, not available
import type { ImportKind } from "@/lib/import";

export type IntegrationCategory =
  | "aultrum"
  | "care-records"
  | "data"
  | "accounting"
  | "messaging"
  | "compliance"
  | "payroll";

export const CATEGORIES: {
  id: IntegrationCategory;
  label: string;
  intro: string;
}[] = [
  {
    id: "aultrum",
    label: "Aultrum",
    intro: "Sign-in, the carer app and the other Aultrum products.",
  },
  {
    id: "care-records",
    label: "Care-records systems",
    intro:
      "Visit schedules come across from your care-records system. Only the logistics: care notes, plans and health details never come into Flowstate.",
  },
  {
    id: "data",
    label: "Reference data",
    intro: "Public data Flowstate looks up for you.",
  },
  {
    id: "accounting",
    label: "Accounting",
    intro: "Arrives with Office → Invoice.",
  },
  {
    id: "messaging",
    label: "Messaging",
    intro: "Arrives with Persona → Pushbots.",
  },
  {
    id: "compliance",
    label: "Compliance checks",
    intro: "Feed the Compliance layer.",
  },
  {
    id: "payroll",
    label: "Payroll and pensions",
    intro: "Arrives with Office → Payroll.",
  },
];

export type Availability = "live" | "file" | "planned";

export interface IntegrationDefinition {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  availability: Availability;
  /** For "file": which import its export goes through. */
  importKind?: ImportKind;
}

const careRecords = (key: string, name: string): IntegrationDefinition => ({
  key,
  name,
  category: "care-records",
  availability: "file",
  importKind: "visits",
  description: `Export visits from ${name} as CSV and bring them in through Import. A direct connection needs a partner agreement with the supplier; it isn't available yet.`,
});

export const INTEGRATIONS: IntegrationDefinition[] = [
  {
    key: "aultrum-id",
    name: "Aultrum ID",
    category: "aultrum",
    availability: "live",
    description:
      "Everyone signs in with Aultrum ID, with two-step if your organisation requires it.",
  },
  {
    key: "carer-app",
    name: "Aultrum carer app",
    category: "aultrum",
    availability: "live",
    description:
      "Carers see their Flowstate shifts, check in and out, and ask for work in the Aultrum carer app.",
  },
  {
    key: "gateway",
    name: "Gateway reception (Elements add-on)",
    category: "aultrum",
    availability: "live",
    description:
      "Your AI reception, an Elements add-on. Switch it on under Elements add-on: it learns your carers and key persons, and its enquiries and messages come back here.",
  },
  {
    key: "pleasant-supply",
    name: "Agencies on Pleasant",
    category: "aultrum",
    availability: "planned",
    description:
      "Today, request staff from Pleasant agencies in Aultrum Workspace Supply (linked from Supply → Request). Seeing those requests inside Flowstate's Supply is planned.",
  },
  {
    key: "peak",
    name: "Peak (Elements add-on)",
    category: "aultrum",
    availability: "live",
    description:
      "Recognition and rewards, an Elements add-on. Switch it on under Elements add-on: check-ins, completed visits and praise score points.",
  },
  careRecords("birdie", "Birdie"),
  careRecords("pass", "PASS (EveryLIFE)"),
  careRecords("access", "Access Care Planning"),
  careRecords("nourish", "Nourish"),
  careRecords("carelinelive", "CareLineLive"),
  {
    key: "spreadsheet",
    name: "Any other system or spreadsheet",
    category: "care-records",
    availability: "file",
    importKind: "visits",
    description:
      "Carers, Packages and visits from any CSV. Columns about health or needs are left out automatically.",
  },
  {
    key: "postcodes",
    name: "Postcode lookup (postcodes.io)",
    category: "data",
    availability: "live",
    description:
      "Turns carers' and Packages' postcodes into locations for travel distance. Only the postcode is sent.",
  },
  {
    key: "bank-holidays",
    name: "UK bank holidays (GOV.UK)",
    category: "data",
    availability: "live",
    description:
      "The official GOV.UK calendar for your nation, updated daily. Bank holidays are marked on shifts.",
  },
  {
    key: "xero",
    name: "Xero",
    category: "accounting",
    availability: "planned",
    description:
      "Invoices to councils and clients go to Xero, and payments come back.",
  },
  {
    key: "quickbooks",
    name: "QuickBooks, Sage",
    category: "accounting",
    availability: "planned",
    description: "Invoice and payment sync.",
  },
  {
    key: "twilio",
    name: "Your own Twilio number",
    category: "messaging",
    availability: "planned",
    description: "Pushbots text carers from a number you already have.",
  },
  {
    key: "whatsapp",
    name: "WhatsApp Business",
    category: "messaging",
    availability: "planned",
    description: "Shift offers and replies over WhatsApp.",
  },
  {
    key: "dbs",
    name: "DBS Update Service",
    category: "compliance",
    availability: "planned",
    description:
      "Check a carer's DBS certificate is still current, automatically.",
  },
  {
    key: "right-to-work",
    name: "Digital right to work",
    category: "compliance",
    availability: "planned",
    description: "Certified identity checks and Home Office share codes.",
  },
  {
    key: "hmrc-rti",
    name: "HMRC RTI and pensions",
    category: "payroll",
    availability: "planned",
    description: "Submit payroll returns and pension contributions directly.",
  },
];
