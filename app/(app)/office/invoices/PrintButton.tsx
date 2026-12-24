"use client";

import { ghostButtonClass } from "@/components/ui";

/** The browser's print dialog, which can also save as PDF. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={ghostButtonClass}
    >
      Print or save as PDF
    </button>
  );
}
