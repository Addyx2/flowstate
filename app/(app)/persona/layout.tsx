import { listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";

import { PersonaSidebar } from "./PersonaSidebar";

export const dynamic = "force-dynamic";

/** Persona's own side panel, the way Claude lays out projects and chats (D74, D76). */
export default async function PersonaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireOffice();
  const now = new Date();
  const [associate, assist] = await Promise.all([
    listChats(user, now, { mode: "ASSOCIATE", take: 30 }),
    listChats(user, now, { mode: "ASSIST", take: 30 }),
  ]);
  const link = (c: { id: string; title: string; pinned: boolean }) => ({
    id: c.id,
    title: c.title,
    pinned: c.pinned,
  });
  return (
    <div className="lg:flex">
      <PersonaSidebar
        associate={associate.map(link)}
        assist={assist.map(link)}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
