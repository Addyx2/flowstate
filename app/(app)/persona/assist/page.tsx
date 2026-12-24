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
        intro="Assist is the quick helper on every other page (⌘J). Start or carry on a chat with it here."
      />
      <Workspace chats={chats} initial={null} />
    </Page>
  );
}
