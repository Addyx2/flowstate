import { listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";
import { historyFor } from "@/lib/rounds";

import { PersonaSidebar } from "./PersonaSidebar";

export const dynamic = "force-dynamic";

/**
 * Persona's own side panel, the way Claude lays out projects and chats (D74):
 * New chat, Rounds, Associate chats, and Recent Assists folded away.
 */
export default async function PersonaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireOffice();
  const now = new Date();
  const [associate, assist, rounds] = await Promise.all([
    listChats(user, now, { mode: "ASSOCIATE", take: 30 }),
    listChats(user, now, { mode: "ASSIST", take: 30 }),
    historyFor(user, { take: 5 }),
  ]);
  return (
    <div className="lg:flex">
      <PersonaSidebar
        associate={associate.map((c) => ({
          id: c.id,
          title: c.title,
          pinned: c.pinned,
        }))}
        assist={assist.map((c) => ({
          id: c.id,
          title: c.title,
          pinned: c.pinned,
        }))}
        rounds={rounds.map((r) => ({
          id: r.id,
          title: r.title,
          kind: r.kind,
          href: r.chatHref ?? r.object?.href ?? "/persona/rounds",
          about: r.object?.label ?? null,
        }))}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
