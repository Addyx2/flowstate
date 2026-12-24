import { Page, PageHeader } from "@/components/ui";
import { listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";

import { Workspace } from "./Workspace";

export const metadata = { title: "Recent Assists" };
export const dynamic = "force-dynamic";

export default async function AssistPage() {
  const user = await requireOffice();
  const chats = await listChats(user, new Date(), { mode: "ASSIST" });
  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // RECENT ASSISTS"
        title="Recent Assists"
        intro="Your chats with Assist, the helper that floats beside every page (⌘J). Carry one on here. Anything that changes a rota waits for you to confirm; only you can see your chats."
      />
      <Workspace chats={chats} initial={null} />
    </Page>
  );
}
