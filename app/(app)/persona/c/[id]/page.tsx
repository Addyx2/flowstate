import { notFound, redirect } from "next/navigation";

import { chatView } from "@/lib/assist-chats";
import { requireOffice } from "@/lib/auth";

import { Workspace } from "../../assist/Workspace";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const view = await chatView(user, (await params).id);
  return { title: view ? `${view.title} · Associate` : "Associate" };
}

/** An Associate chat on its own page (D71). */
export default async function AssociateChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOffice();
  const { id } = await params;
  const view = await chatView(user, id);
  if (!view) notFound();
  if (view.mode !== "ASSOCIATE") redirect(`/persona/assist/c/${view.id}`);
  return <Workspace key={view.id} initial={view} mode="ASSOCIATE" />;
}
