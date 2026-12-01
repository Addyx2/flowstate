import Link from "next/link";

import { Badge, Card, Page, PageHeader } from "@/components/ui";
import { requireOffice } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ELEMENTS, type ElementModule } from "@/lib/elements";

export const metadata = { title: "Elements" };
export const dynamic = "force-dynamic";

export default async function ElementsPage() {
  const user = await requireOffice();
  const on = new Set((await prisma.elementInstall.findMany({ where: { agencyId: user.agencyId }, select: { module: true } })).map((i) => i.module));
  return (
    <Page>
      <PageHeader eyebrow="ELEMENTS" title="Elements" intro="Aultrum add-ons that run in the Elements console and work with Flowstate. Switch each on for your organisation; its screen then appears here." />
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(ELEMENTS) as ElementModule[]).map((m) => (
          <Link key={m} href={`/elements/${m}`} className="block">
            <Card className="h-full transition hover:border-faint">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="font-serif text-[24px] text-ink">{ELEMENTS[m].name}</p>
                {on.has(m) ? <Badge tone="ok">On</Badge> : <Badge>Off</Badge>}
              </div>
              <p className="text-[14px] text-muted">{ELEMENTS[m].what}</p>
            </Card>
          </Link>
        ))}
      </div>
    </Page>
  );
}
