import { requireOffice } from "@/lib/auth";
import { careToday } from "@/lib/care-today";
import { lookAhead } from "@/lib/look-ahead";

import { PersonaHome } from "./PersonaHome";

export const metadata = { title: "Persona" };
export const dynamic = "force-dynamic";

const hourNow = () =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );

/** Persona (D71, D76): ask Associate, with what needs you today just below. */
export default async function PersonaPage() {
  const user = await requireOffice();
  const [care, ahead] = await Promise.all([
    careToday(user.agencyId),
    lookAhead(user.agencyId),
  ]);
  const h = hourNow();
  const first = user.name.split(" ")[0];
  const v = care.visits;
  // The day in one line; anything at zero is left out.
  const summary = [
    v.total ? `${v.done} of ${v.total} visits done` : "No visits today",
    v.underway ? `${v.underway} under way` : null,
    v.missed ? `${v.missed} not checked in` : null,
    v.late ? `${v.late} late` : null,
    care.open ? `${care.open} open in the next 48 hours` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PersonaHome
      greeting={`${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${first}`}
      items={care.items}
      summary={summary}
      open={care.open}
      ahead={ahead.slice(0, 3)}
    />
  );
}
