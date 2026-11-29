import { Page, PageHeader } from "@/components/ui";
import { listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";

import { Workspace } from "./Workspace";

export const metadata = { title: "Assist" };
export const dynamic = "force-dynamic";

export default async function AssistPage() {
  const user = await requireOffice();
  const chats = await listChats(user);
  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // ASSIST"
        title="Assist"
        intro="Ask about your agency, or tell Assist what to do. It looks things up straight away; anything that changes a rota waits for you to confirm. Your chats are saved, and only you can see them."
      />
      <Workspace chats={chats} initial={null} />
    </Page>
  );
}
