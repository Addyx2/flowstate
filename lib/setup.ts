// The steps to get an organisation going, and the sentence at the top of the
// Watchboard (D82, after Tenurage's Today). A step ticks itself once it's done.
import { prisma } from "./db";

export interface SetupStep {
  key: string;
  title: string;
  href: string;
  done: boolean;
}

/** The steps this person can take; only admins invite people and connect texts. */
export async function setupSteps(user: {
  agencyId: string;
  role: string;
}): Promise<SetupStep[]> {
  const where = { agencyId: user.agencyId };
  const one = { where, select: { id: true } };
  const [carer, pkg, team, rota, shift, users] = await Promise.all([
    prisma.carer.findFirst(one),
    prisma.package.findFirst(one),
    prisma.teamMember.findFirst({
      where: { package: where },
      select: { packageId: true },
    }),
    prisma.rota.findFirst(one),
    prisma.shift.findFirst(one),
    prisma.user.count({ where: { ...where, role: { not: "CARER" } } }),
  ]);
  const admin = user.role === "ADMIN";
  return [
    {
      key: "carers",
      title: "Add your carers",
      href: admin ? "/account/import" : "/workforce/onboarding",
      done: !!carer,
    },
    {
      key: "packages",
      title: "Add your Packages",
      href: "/packages",
      done: !!pkg,
    },
    {
      key: "teams",
      title: "Put carers in a Package's team",
      href: "/workforce/teams",
      done: !!team,
    },
    // Shifts without a rota are fine too: either gets the visits in.
    {
      key: "shifts",
      title: "Set up a rota or your first shift",
      href: "/shifts/rotas",
      done: !!rota || !!shift,
    },
    ...(admin
      ? [
          {
            key: "people",
            title: "Invite a coordinator",
            href: "/account/organisation",
            done: users > 1,
          },
        ]
      : []),
  ];
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number, one: string) =>
  `${WORDS[n] ?? n} ${one}${n === 1 ? "" : "s"}`;

/** The day in a sentence. While setting up, it says the steps left, so it never says nothing is waiting above a list of things to do. */
export function daySummary(d: {
  visits: number;
  open: number;
  inbox: number;
  stepsLeft: number;
}): string {
  const visits = d.visits ? `${count(d.visits, "visit")} today` : null;
  const parts = d.stepsLeft
    ? [
        visits,
        `${count(d.stepsLeft, "setup step")} left`,
        d.inbox ? `${count(d.inbox, "thing")} in your inbox` : null,
      ]
    : [
        visits ?? "no visits today",
        d.open ? `${count(d.open, "open shift")} in the next 48 hours` : null,
        d.inbox
          ? `${count(d.inbox, "thing")} in your inbox`
          : d.open
            ? null
            : "nothing waiting on you",
      ];
  const s = parts.filter(Boolean).join(", ");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}
