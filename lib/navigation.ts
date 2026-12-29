import { elementsOn } from "./elements-flag";

/**
 * Coordinator sidebar. Spec: docs/spec/navigation.md — if this file and the
 * spec disagree, the spec wins.
 */

export interface NavItem {
  href: string;
  label: string;
  /** One line shown on the page until it's built. */
  purpose: string;
  built?: boolean;
}

/** The sidebar's three lists, switched with the toggle at the top (D15). */
export type NavGroup = "flowstate" | "persona" | "elements";

export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "flowstate" as const, label: "Flowstate" },
  { id: "persona" as const, label: "Persona" },
  { id: "elements" as const, label: "Elements add-on" },
].filter((g) => g.id !== "elements" || elementsOn()); // hidden in the pilot (D54)

export interface NavSection {
  title: string;
  /** Which list it appears in. Omitted = pinned outside the lists (see `pinned`). */
  group?: NavGroup;
  /** Sections outside the lists: "top" sits above the toggle (Watchboard), "bottom" below every list (Account). */
  pinned?: "top" | "bottom";
  icon: string; // SVG path, 24×24
  /** Section with a single page (e.g. Watchboard) has no items. */
  href?: string;
  purpose?: string;
  /** Single-page section with a real page. */
  built?: boolean;
  adminOnly?: boolean;
  items?: NavItem[];
}

const ALL_SECTIONS: NavSection[] = [
  {
    title: "Workforce",
    group: "flowstate",
    icon: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8",
    items: [
      {
        href: "/workforce/onboarding",
        label: "Onboarding",
        purpose: "Bring new carers in: application, checks and ready to work.",
        built: true,
      },
      {
        href: "/workforce/directory",
        label: "Directory",
        purpose: "Carers and coordinators; each carer has a full profile.",
        built: true,
      },
      {
        href: "/workforce/teams",
        label: "Teams",
        purpose:
          "The care team around each Package: a care receiver or a care home.",
        built: true,
      },
    ],
  },
  {
    title: "Packages",
    group: "flowstate",
    icon: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
    items: [
      {
        href: "/packages",
        label: "All packages",
        purpose:
          "Every Package in one list; filter by type, search by name or postcode.",
        built: true,
      },
      {
        href: "/packages/categories",
        label: "By category",
        purpose:
          "The same Packages grouped by type: care homes and residents, hospices and patients, care at home and more.",
        built: true,
      },
    ],
  },
  {
    title: "Shifts",
    group: "flowstate",
    icon: "M8 2v3M16 2v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
    items: [
      {
        href: "/shifts/rotas",
        label: "Rotas",
        purpose: "A calendar of shifts by week or day, and the week that repeats.",
        built: true,
      },
      {
        href: "/shifts/open",
        label: "Open",
        purpose: "Shifts nobody is booked on yet.",
        built: true,
      },
      {
        href: "/shifts/manage",
        label: "Manage",
        purpose: "All shifts: create, change and cancel.",
        built: true,
      },
      {
        href: "/shifts/requests",
        label: "Request",
        purpose: "Requests from carers: shifts they want, swaps and time off.",
        built: true,
      },
    ],
  },
  {
    title: "Cases",
    group: "flowstate",
    icon: "M9 4h6l1 2h3v14H5V6h3zM9 11h6M9 15h4",
    href: "/cases",
    built: true,
    purpose:
      "Incidents to follow through, from a missed visit to a medication error: reported, investigated, acted on and resolved, with Associate to help.",
  },
  {
    title: "Supply",
    group: "flowstate",
    icon: "M3 7h13v10H3zM16 10h3l2 3v4h-5M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    items: [
      {
        href: "/supply/request",
        label: "Request",
        purpose:
          "Request workforce from agencies on Pleasant, or from your Preferred Supply List.",
        built: true,
      },
      {
        href: "/supply/manage",
        label: "Manage",
        purpose: "Requests made, agency workers booked and their timesheets.",
        built: true,
      },
    ],
  },
  {
    title: "Watchboard",
    pinned: "top",
    icon: "M3 4h7v7H3zM14 4h7v12h-7zM3 13h7v7H3zM14 17h7v3h-7z",
    href: "/watchboard",
    built: true,
    purpose:
      "The important parts of every feature, in one view, with the Qualifiers as cards.",
  },
  {
    title: "Persona",
    group: "persona",
    // Opens Persona, which has its own side panel (D74).
    href: "/persona",
    built: true,
    icon: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
    items: [
      {
        href: "/persona",
        label: "Associate",
        purpose:
          "How can I help you today? Active care coordination: today's visits, cover and checks, put in order, with a plan for you to confirm.",
        built: true,
      },
      {
        href: "/persona/rounds",
        label: "Rounds",
        purpose:
          "The history of what Associate has done for you: changes you confirmed, routine runs, close watches that came true, tasks done.",
        built: true,
      },
      {
        href: "/persona/efficiency",
        label: "Efficiency",
        purpose:
          "How care is going beyond the Layers: familiar faces, visits kept, time given, travel and empathy.",
        built: true,
      },
      {
        href: "/persona/memory",
        label: "Memory",
        purpose:
          "What your office has asked Persona to remember, and what it has learned from your decisions.",
        built: true,
      },
      {
        href: "/persona/pushbots",
        label: "Pushbots",
        purpose:
          "Fills open shifts by text: offers go to the best-placed carers, and the first YES is booked.",
        built: true,
      },
    ],
  },
  {
    title: "Office",
    group: "flowstate",
    icon: "M12 3l8 3v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z",
    adminOnly: true,
    items: [
      {
        href: "/office/payroll",
        label: "Payroll",
        purpose:
          "Your carers' hours for a pay period, to hand to your payroll.",
        built: true,
      },
      {
        href: "/office/payers",
        label: "Payers and contracts",
        purpose:
          "Who pays for each Package (councils, the NHS, the person or family), on which rate card, with hours commissioned each week and how often to invoice.",
        built: true,
      },
      {
        href: "/office/invoices",
        label: "Invoice",
        purpose:
          "Invoices from supply agencies, and invoices to councils and clients generated from Packages.",
        built: true,
      },
      {
        href: "/office/bids",
        label: "Bid",
        purpose:
          "Bid for hospital-discharge packages and see which ones you can cover. Logistics only, no clinical detail.",
        built: true,
      },
    ],
  },
  {
    title: "Elements add-on",
    group: "elements",
    icon: "M4 5h4a1 1 0 0 1 1 1v2a2 2 0 0 0 4 0V6a1 1 0 0 1 1-1h4v4h-2a2 2 0 0 0 0 4h2v4h-4a1 1 0 0 1-1-1v-2a2 2 0 0 0-4 0v2a1 1 0 0 1-1 1H4z",
    items: [
      {
        href: "/elements/gateway",
        label: "Gateway reception",
        purpose:
          "Your AI reception: answers calls, texts and web chat, and passes everything to you.",
        built: true,
      },
      {
        href: "/elements/peak",
        label: "Peak",
        purpose: "Recognition and rewards.",
        built: true,
      },
    ],
  },
  {
    title: "Account",
    pinned: "bottom",
    icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    adminOnly: true,
    items: [
      {
        href: "/account/settings",
        label: "Settings",
        purpose: "Settings, starting with the audit log.",
        built: true,
      },
      {
        href: "/account/integrations",
        label: "Integrations",
        purpose: "How Flowstate connects with the systems you already use.",
        built: true,
      },
      {
        href: "/account/credits",
        label: "Plan and credits",
        purpose:
          "Your organisation's plan, the carers it covers, Persona Credits and today's usage limits.",
        built: true,
      },
      {
        href: "/account/organisation",
        label: "Organisation",
        purpose: "Your organisation's name, and who can sign in and as what.",
        built: true,
      },
      {
        href: "/account/links",
        label: "Links",
        purpose:
          "Publish anything as a link: a shift request to an agency, a carer invite, a praise link for a family, and more.",
        built: true,
      },
      {
        href: "/account/import",
        label: "Import",
        purpose:
          "Bring carers, Packages and visits across from spreadsheets or other systems.",
        built: true,
      },
    ],
  },
];

/** The sidebar's sections. Elements are hidden in the pilot (D54). */
export const NAVIGATION: NavSection[] = ALL_SECTIONS.filter(
  (s) => s.group !== "elements" || elementsOn(),
);

/** Find the page for a path, for placeholder pages. */
export function findPage(
  path: string,
): { section: NavSection; item?: NavItem } | null {
  for (const section of NAVIGATION) {
    if (section.href === path) return { section };
    const item = section.items?.find((i) => i.href === path);
    if (item) return { section, item };
  }
  return null;
}

/** Which list a path belongs to, so the sidebar opens on the right one. */
export function groupForPath(path: string): NavGroup | null {
  for (const section of NAVIGATION) {
    if (!section.group) continue;
    const hrefs = [section.href, ...(section.items ?? []).map((i) => i.href)];
    if (hrefs.some((h) => h && (path === h || path.startsWith(`${h}/`))))
      return section.group;
  }
  if (elementsOn() && (path === "/elements" || path.startsWith("/elements/")))
    return "elements";
  return null;
}

/** Shortcuts offered in the ⌘K palette alongside the pages. */
export const QUICK_ACTIONS: {
  label: string;
  href: string;
  keywords: string;
  adminOnly?: boolean;
}[] = [
  {
    label: "Fill open shifts",
    href: "/shifts/open",
    keywords: "cover book assign unfilled",
  },
  {
    label: "Notepads: write or read notes",
    href: "/watchboard/notepads",
    keywords: "note notes notepad sticky share coordinators office memo",
  },
  {
    label: "Add a shift",
    href: "/shifts/manage",
    keywords: "new create visit",
  },
  {
    label: "Add a resident or patient",
    href: "/packages",
    keywords: "care home hospice residents patients room ward package",
  },
  {
    label: "Generate a week from rotas",
    href: "/shifts/rotas?view=pattern",
    keywords: "rota pattern schedule week",
  },
  {
    label: "Checks and expiry",
    href: "/workforce/onboarding/checks",
    keywords: "compliance dbs right to work training expiring expired renew",
  },
  {
    label: "Answer carers' requests",
    href: "/shifts/requests",
    keywords: "swap time off holiday leave",
  },
  {
    label: "Import carers, Packages or visits",
    href: "/account/import",
    keywords: "csv spreadsheet birdie access pass upload",
    adminOnly: true,
  },
  {
    label: "Make a link",
    href: "/account/links",
    keywords: "praise invite shift request agency publish share",
    adminOnly: true,
  },
  {
    label: "Add a coordinator or admin",
    href: "/account/organisation",
    keywords: "people team user invite role",
    adminOnly: true,
  },
  {
    label: "A carer can't work: plan their cover",
    href: "/persona/cover",
    keywords: "sick off absent away cover plan swap all shifts",
  },
  {
    label: "How Persona behaves: ethics and character",
    href: "/persona/behaviour",
    keywords: "ai rules safe fair trust guidance",
  },
  {
    label: "Fill a shift by text",
    href: "/persona/pushbots",
    keywords: "pushbots sms text offer wave carers",
  },
  {
    label: "Ask agencies to cover a shift",
    href: "/supply/request",
    keywords: "supply agency worker preferred supply list psl cover",
  },
  {
    label: "Associate: plan today's care",
    href: "/persona",
    keywords: "associate persona help today plan coordinate care manager",
  },
  {
    label: "Recent Assists",
    href: "/persona/assist",
    keywords: "assist chats history recent",
  },
  {
    label: "Rounds: what Associate has done",
    href: "/persona/rounds",
    keywords:
      "associate routine schedule briefing directive rule watch let me know",
  },
  {
    label: "Plan, Persona Credits and usage",
    href: "/account/credits",
    keywords: "allowance balance top up billing plan price carers credits usage limits texts assist",
    adminOnly: true,
  },
  {
    label: "Audit log",
    href: "/account/settings/audit",
    keywords: "history activity changes who did export",
    adminOnly: true,
  },
  {
    label: "Decisions: who was suggested and chosen",
    href: "/account/settings/decisions",
    keywords: "log why carer picked suggestion booking learn",
    adminOnly: true,
  },
];

/** Every built page a role can open, for the ⌘K palette. */
export function pagesFor(
  role: string,
): { label: string; href: string; section: string }[] {
  const out: { label: string; href: string; section: string }[] = [];
  for (const s of NAVIGATION) {
    if (s.adminOnly && role !== "ADMIN") continue;
    if (s.href && s.built)
      out.push({ label: s.title, href: s.href, section: s.title });
    for (const i of s.items ?? [])
      if (i.built) out.push({ label: i.label, href: i.href, section: s.title });
  }
  return out;
}
