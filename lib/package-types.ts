// Package types (D59, D60). The type is a feature of a Package, not where it
// lives: every Package is in one list, filtered or grouped by type. Some types
// have a subset of people: a care home's Residents, a hospice's Patients.
//
// The subset holds what carers and coordinators need to find and reach the
// person: a name, where they are, when they arrived or left, a language to
// speak, a preferred carer gender (D64) and their own contacts. Nothing about their health, needs,
// conditions, medication or how they are: that is a care record and stays
// with the provider (docs/scope.md). A field is added here only after
// checking it against that page.
import type { PackageKind } from "@prisma/client";

export type MemberLabels = {
  /** "Resident" / "Patient". */
  singular: string;
  plural: string;
  room: string;
  unit: string;
  started: string;
  ended: string;
  /** What to call someone who has left, e.g. "Moved out". */
  endedState: string;
};

export type PackageType = {
  kind: PackageKind;
  /** Filter in the list: /packages?type=<slug>. */
  slug: string;
  label: string;
  plural: string;
  /** One line under the title on the type's page. */
  intro: string;
  /** Placeholder for the short name. */
  nameHint: string;
  /** Carers visit someone's own home (travel, home-visit rules) rather than a setting. */
  homeVisit: boolean;
  members: MemberLabels | null;
};

export const PACKAGE_TYPES: PackageType[] = [
  {
    kind: "CARE_HOME",
    slug: "care-homes",
    label: "Care home",
    plural: "Care homes",
    intro:
      "Homes you staff: their units and their Residents, the team and the shifts.",
    nameHint: "e.g. Oakwood House",
    homeVisit: false,
    members: {
      singular: "Resident",
      plural: "Residents",
      room: "Room",
      unit: "Unit or floor",
      started: "Moved in",
      ended: "Moved out",
      endedState: "Moved out",
    },
  },
  {
    kind: "CARE_RECEIVER",
    slug: "domiciliary",
    label: "Domiciliary",
    plural: "Domiciliary",
    intro:
      "Care at home: one Package for each person you visit, with their visit times and team.",
    nameHint: "e.g. Mrs A.",
    homeVisit: true,
    members: null,
  },
  {
    kind: "HOSPICE",
    slug: "hospices",
    label: "Hospice",
    plural: "Hospices",
    intro:
      "Hospices you staff: their wards and their Patients, the team and the shifts.",
    nameHint: "e.g. St Anne's Hospice",
    homeVisit: false,
    members: {
      singular: "Patient",
      plural: "Patients",
      room: "Room or bed",
      unit: "Ward",
      started: "Admitted",
      ended: "Discharged",
      endedState: "Discharged",
    },
  },
  {
    kind: "COMPANIONSHIP",
    slug: "companionship",
    label: "Companionship",
    plural: "Companionship",
    intro: "Companionship visits: company, outings and help around the home.",
    nameHint: "e.g. Mr B.",
    homeVisit: true,
    members: null,
  },
  {
    kind: "SUPPORTED_LIVING",
    slug: "supported-living",
    label: "Supported living",
    plural: "Supported living",
    intro:
      "Supported living: a person in their own tenancy, with the visits and team around them.",
    nameHint: "e.g. Ms C.",
    homeVisit: true,
    members: null,
  },
  {
    kind: "LIVE_IN",
    slug: "live-in",
    label: "Live-in",
    plural: "Live-in",
    intro:
      "Live-in care: a carer living with the person, with rotations and handovers.",
    nameHint: "e.g. Mrs D.",
    homeVisit: true,
    members: null,
  },
];

const BY_KIND = new Map(PACKAGE_TYPES.map((t) => [t.kind, t]));
const BY_SLUG = new Map(PACKAGE_TYPES.map((t) => [t.slug, t]));

export const packageType = (kind: PackageKind): PackageType =>
  BY_KIND.get(kind)!;
export const packageTypeBySlug = (slug: string): PackageType | null =>
  BY_SLUG.get(slug) ?? null;
export const packageLabel = (kind: PackageKind) => packageType(kind).label;
export const packageHref = (p: { id: string }) => `/packages/${p.id}`;

/** Types where carers visit someone's own home. */
export const HOME_VISIT_KINDS: PackageKind[] = PACKAGE_TYPES.filter(
  (t) => t.homeVisit,
).map((t) => t.kind);
/** Types that are a setting (a care home, a hospice). */
export const SETTING_KINDS: PackageKind[] = PACKAGE_TYPES.filter(
  (t) => !t.homeVisit,
).map((t) => t.kind);
export const PACKAGE_KINDS = PACKAGE_TYPES.map((t) => t.kind) as [
  PackageKind,
  ...PackageKind[],
];

/** The only fields a resident or patient has. Short, so they can't hold a care note. */
export const MEMBER_FIELDS = [
  "name",
  "room",
  "unit",
  "language",
  "preferredCarerGender",
  "startedOn",
  "endedOn",
] as const;
export const MEMBER_LIMITS = {
  name: 40,
  room: 20,
  unit: 40,
  language: 30,
} as const;

/** The two ways to look at Packages (D60): one list, or grouped by type. */
export const PACKAGE_VIEWS = [
  { href: "/packages", label: "All packages" },
  { href: "/packages/categories", label: "By category" },
];
