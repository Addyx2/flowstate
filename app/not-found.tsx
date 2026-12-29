import Link from "next/link";

import { buttonClass } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <h1 className="font-serif text-title1 text-ink">We can&apos;t find that page</h1>
      <p className="mb-6 mt-2 text-callout text-muted">The address may be wrong, or the link may have ended.</p>
      <Link href="/" className={buttonClass}>
        Go to Flowstate
      </Link>
    </main>
  );
}
