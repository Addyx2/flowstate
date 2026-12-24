import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { linkClass, Page, PageHeader } from "@/components/ui";
import { chatView, listChats } from "@/lib/assist-chats";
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
  const [view, chats] = await Promise.all([
    chatView(user, id),
    listChats(user, new Date(), { mode: "ASSOCIATE" }),
  ]);
  if (!view) notFound();
  if (view.mode !== "ASSOCIATE") redirect(`/persona/assist/c/${view.id}`);
  return (
    <Page>
      <PageHeader
        eyebrow="PERSONA // ASSOCIATE"
        title="Associate"
        actions={
          <Link href="/persona" className={linkClass}>
            Today&apos;s care →
          </Link>
        }
      />
      <Workspace key={view.id} chats={chats} initial={view} mode="ASSOCIATE" />
    </Page>
  );
}
