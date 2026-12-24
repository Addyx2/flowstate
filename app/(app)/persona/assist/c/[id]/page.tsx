import { notFound, redirect } from "next/navigation";

import { Page, PageHeader } from "@/components/ui";
import { chatView, listChats } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";

import { Workspace } from "../../Workspace";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const view = await chatView(user, (await params).id);
  return { title: view ? `${view.title} · Assist` : "Assist" };
}

export default async function AssistChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const { id } = await params;
  const [view, chats] = await Promise.all([
    chatView(user, id),
    listChats(user, new Date(), { mode: "ASSIST" }),
  ]);
  if (!view) notFound();
  if (view.mode === "ASSOCIATE") redirect(`/persona/c/${view.id}`);
  return (
    <Page>
      <PageHeader eyebrow="PERSONA // RECENT ASSISTS" title="Assist" />
      <Workspace key={view.id} chats={chats} initial={view} />
    </Page>
  );
}
