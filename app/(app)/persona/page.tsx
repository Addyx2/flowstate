import Link from "next/link";

import { cn } from "@/components/ui";
import { listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";
import { careToday } from "@/lib/care-today";
import { prisma } from "@/lib/db";
import { historyFor } from "@/lib/rounds";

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
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
});

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "bad" | "warn" | "ok";
}) {
  return (
    <div>
      <p
        className={cn(
          "font-serif text-[26px] leading-none",
          tone === "bad"
            ? "text-bad"
            : tone === "warn"
              ? "text-warn"
              : tone === "ok"
                ? "text-ok"
                : "text-ink",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[12px] text-muted">{label}</p>
    </div>
  );
}

/**
 * Persona (D71): Associate is the manager — active care coordination, asked
 * here like a chat — and Assist is the helper floating beside every page.
 */
export default async function PersonaPage() {
  const user = await requireOffice();
  const now = new Date();
  const [care, associateChats, assistCount, rounds] = await Promise.all([
    careToday(user.agencyId, now),
    listChats(user, now, { mode: "ASSOCIATE", take: 4 }),
    prisma.assistConversation.count({
      where: { userId: user.id, mode: "ASSIST" },
    }),
    historyFor(user, {
      since: new Date(now.getTime() - 7 * 86_400_000),
      take: 500,
    }),
  ]);
  const doneThisWeek = rounds.length;
  const h = hourNow();
  const first = user.name.split(" ")[0];
  const greeting = `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${first}`;
  const v = care.visits;
  const allWell = !care.items.length;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-8 sm:px-8">
      <PersonaHome
        greeting={greeting}
        items={care.items}
        after={
          <div className="mx-auto mt-6 grid max-w-3xl gap-6 text-[14px] sm:grid-cols-2 lg:hidden">
            <div>
              <p className="mb-2 text-[12px] text-faint">
                Recent with Associate
              </p>
              {associateChats.length ? (
                <ul className="space-y-1">
                  {associateChats.map((c) => (
                    <li key={c.id} className="flex justify-between gap-3">
                      <Link
                        href={`/persona/c/${c.id}`}
                        className="truncate text-ink hover:underline"
                      >
                        {c.title}
                      </Link>
                      <span className="shrink-0 text-[12px] text-faint">
                        {day.format(c.updatedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-faint">
                  Your plans with Associate appear here.
                </p>
              )}
            </div>
            <ul className="space-y-1 sm:text-right">
              <li>
                <Link
                  href="/persona/assist"
                  className="text-accent hover:underline"
                >
                  Recent Assists{assistCount ? ` (${assistCount})` : ""} →
                </Link>
              </li>
              <li>
                <Link
                  href="/persona/rounds"
                  className="text-accent hover:underline"
                >
                  Rounds
                  {doneThisWeek ? ` · ${doneThisWeek} this week` : ""} →
                </Link>
              </li>
              <li>
                <Link
                  href="/persona/pushbots"
                  className="text-accent hover:underline"
                >
                  Pushbots →
                </Link>
              </li>
            </ul>
          </div>
        }
      >
        <div className="mb-5 flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-medium text-ink">Care today</p>
          <p className={cn("text-[13px]", allWell ? "text-ok" : "text-muted")}>
            {allWell
              ? "Nothing needs you right now"
              : `${care.items.length} ${care.items.length === 1 ? "thing needs" : "things need"} you`}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-5">
          <Stat label="visits done" value={`${v.done}/${v.total}`} />
          <Stat label="under way" value={v.underway} />
          <Stat
            label="not checked in"
            value={v.missed}
            tone={v.missed ? "bad" : "ok"}
          />
          <Stat
            label="late today"
            value={v.late}
            tone={v.late ? "warn" : "ok"}
          />
          <Stat
            label="open, next 48h"
            value={care.open}
            tone={care.open ? "warn" : "ok"}
          />
        </div>
      </PersonaHome>
    </div>
  );
}
