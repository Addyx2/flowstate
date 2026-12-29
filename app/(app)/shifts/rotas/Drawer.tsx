"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** The side panel for one shift. The calendar stays usable beside it; Esc closes it. */
export function Drawer({ title, sub, close, children }: { title: string; sub?: string; close: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [title, sub]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(close, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, router]);
  return (
    <aside ref={ref} tabIndex={-1} aria-label={title} className="fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-l border-line bg-card shadow-2xl outline-none sm:w-[400px]">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-serif text-[22px] leading-tight">{title}</h2>
          {sub ? <p className="mt-0.5 text-[13px] text-muted">{sub}</p> : null}
        </div>
        <Link href={close} scroll={false} className="rounded-lg border border-line px-2.5 py-1 text-[13px] text-muted hover:text-ink">
          Close
        </Link>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-5">{children}</div>
    </aside>
  );
}
