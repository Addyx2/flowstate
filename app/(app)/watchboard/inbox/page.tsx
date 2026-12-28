import Link from "next/link";

import { Badge, Card, Empty, linkClass, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { ago } from "@/lib/format";
import { INBOX_SOURCE, inboxFor, type InboxSource } from "@/lib/inbox";

import { done } from "./actions";

export const metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const user = await requireOffice();
  const items = await inboxFor(user);
  return (
    <Page>
      <PageHeader
        eyebrow="WATCHBOARD // INBOX"
        title="Inbox"
        intro="Everything Flowstate has handed to a person: answers from carers, shifts nobody took, watches that went off. Yours, and anything for the whole office."
      />
      {items.length === 0 ? <Empty>Nothing waiting on you.</Empty> : null}
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.id}>
            <Card className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink">
                  {i.urgent ? (
                    <span className="mr-2">
                      <Badge tone="bad">Urgent</Badge>
                    </span>
                  ) : null}
                  {i.title}
                </p>
                {i.body ? (
                  <p className="mt-1 whitespace-pre-line text-[14px] text-muted">
                    {i.body}
                  </p>
                ) : null}
                <p className="mt-2 text-[12px] text-muted">
                  {INBOX_SOURCE[i.source as InboxSource] ?? i.source} ·{" "}
                  {i.userId ? "for you" : "for anyone in the office"} ·{" "}
                  {ago(i.sentAt)}
                </p>
              </div>
              <div className="flex items-center gap-4 text-[14px]">
                {i.href ? (
                  <Link className={linkClass} href={i.href}>
                    Open
                  </Link>
                ) : null}
                <form action={done}>
                  <input type="hidden" name="id" value={i.id} />
                  <button
                    className="text-muted hover:text-ink"
                    aria-label={`Done: ${i.title}`}
                  >
                    Done
                  </button>
                </form>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </Page>
  );
}
