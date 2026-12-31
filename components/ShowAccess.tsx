"use client";

import { useState, useTransition } from "react";

import { showAccess } from "@/app/(app)/workforce/actions";

import { linkClass } from "./ui";

/** Fetches a Package's access instructions only when asked. The server logs each look (D106). */
export function ShowAccess({ packageId }: { packageId: string }) {
  const [shown, setShown] = useState<{ text?: string; error?: string }>({});
  const [pending, start] = useTransition();
  if (shown.text) {
    return (
      <span role="status">
        {shown.text}{" "}
        <button type="button" className={linkClass} onClick={() => setShown({})}>
          Hide
        </button>
      </span>
    );
  }
  return (
    <>
      <button type="button" disabled={pending} className={linkClass} onClick={() => start(async () => setShown(await showAccess(packageId)))}>
        {pending ? "Opening…" : "Show"}
      </button>
      <span className="mt-1 block text-caption text-muted">Each look is logged with your name.</span>
      {shown.error ? (
        <span role="alert" className="block text-caption text-bad">
          {shown.error}
        </span>
      ) : null}
    </>
  );
}
