import Link from "next/link";

import { buttonClass, ghostButtonClass, Page, PageHeader } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Page>
      <PageHeader eyebrow="Flowstate" title="We can't find that page" intro="The address may be wrong, or it may have been removed." />
      <div className="flex flex-wrap gap-2">
        <Link href="/watchboard" className={buttonClass}>
          Go to the Watchboard
        </Link>
        <Link href="/shifts/rotas" className={ghostButtonClass}>
          Open the rotas
        </Link>
      </div>
    </Page>
  );
}
