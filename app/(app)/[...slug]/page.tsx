import { notFound } from "next/navigation";

import { Empty, Page, PageHeader } from "@/components/ui";
import { findPage } from "@/lib/navigation";

// Placeholder for every sidebar page that isn't built yet (docs/spec/navigation.md).
// Built pages get their own route folder, which takes precedence over this one.
// Anything else is a wrong address: not-found.tsx beside the layout.

export const dynamic = "force-dynamic";

export default async function Placeholder({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const page = findPage(`/${slug.join("/")}`);
  if (!page) notFound();

  const { section, item } = page;
  return (
    <Page>
      <PageHeader eyebrow={item ? `${section.title} // ${item.label}` : section.title} title={item?.label ?? section.title} intro={item?.purpose ?? section.purpose} />
      <Empty>This page isn&apos;t ready yet.</Empty>
    </Page>
  );
}
