"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { cn } from "@/components/ui";

type Chat = { id: string; title: string; pinned: boolean };
type RoundLink = {
  id: string;
  title: string;
  kind: string;
  href: string;
  about: string | null;
};

const row = (active: boolean) =>
  cn(
    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
    active
      ? "bg-hover font-medium text-ink"
      : "text-muted hover:bg-hover hover:text-ink",
  );

function Glyph({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function Heading({
  children,
  onClick,
  open,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  open?: boolean;
}) {
  const cls =
    "flex w-full items-center gap-1 px-2.5 pb-1 pt-5 text-left text-[11px] font-medium text-faint";
  if (!onClick) return <p className={cls}>{children}</p>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={cn(cls, "hover:text-ink")}
    >
      {children}
      <svg
        viewBox="0 0 24 24"
        className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

function ChatLinks({
  chats,
  base,
  pathname,
  limit,
}: {
  chats: Chat[];
  base: string;
  pathname: string;
  limit: number;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? chats : chats.slice(0, limit);
  return (
    <>
      {shown.map((c) => {
        const href = `${base}/${c.id}`;
        return (
          <Link
            key={c.id}
            href={href}
            title={c.title}
            aria-current={pathname === href ? "page" : undefined}
            className={row(pathname === href)}
          >
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            {c.pinned ? (
              <span className="text-[10px] text-faint">Pinned</span>
            ) : null}
          </Link>
        );
      })}
      {chats.length > limit ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="px-2.5 py-1 text-[12px] text-faint hover:text-ink"
        >
          {all ? "Show less" : `Show ${chats.length - limit} more`}
        </button>
      ) : null}
    </>
  );
}

/** Persona's side panel: like Claude's sidebar, with Rounds where projects sit. */
export function PersonaSidebar({
  associate,
  assist,
  rounds,
}: {
  associate: Chat[];
  assist: Chat[];
  rounds: RoundLink[];
}) {
  const pathname = usePathname();
  const [assistOpen, setAssistOpen] = useState(
    pathname.startsWith("/persona/assist"),
  );
  const is = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="Persona"
      className="sticky top-0 hidden h-screen w-[260px] shrink-0 flex-col overflow-y-auto border-r border-line bg-subtle/60 px-2.5 py-5 lg:flex"
    >
      <p className="px-2.5 pb-3 font-serif text-[20px] text-ink">Persona</p>
      <Link
        href="/persona"
        className="mb-2 flex items-center gap-2 rounded-lg border border-line bg-card px-2.5 py-2 text-[13px] font-medium text-ink shadow-sm hover:border-faint"
      >
        <Glyph d="M12 5v14M5 12h14" />
        New chat with Associate
      </Link>
      <Link
        href="/persona/rounds"
        aria-current={is("/persona/rounds") ? "page" : undefined}
        className={row(is("/persona/rounds"))}
      >
        <Glyph d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2" />
        Rounds
      </Link>
      <Link
        href="/persona/associate"
        aria-current={is("/persona/associate") ? "page" : undefined}
        className={row(is("/persona/associate"))}
      >
        <Glyph d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
        Routines and watches
      </Link>
      <Link
        href="/persona/pushbots"
        aria-current={is("/persona/pushbots") ? "page" : undefined}
        className={row(is("/persona/pushbots"))}
      >
        <Glyph d="M4 5h16v11H8l-4 4z" />
        Pushbots
      </Link>

      <Heading>Rounds</Heading>
      {rounds.length ? (
        <>
          {rounds.map((r) => (
            <Link
              key={r.id}
              href={r.href}
              title={r.title}
              className={row(false)}
            >
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
            </Link>
          ))}
          <Link
            href="/persona/rounds"
            className="px-2.5 py-1 text-[12px] text-faint hover:text-ink"
          >
            All rounds
          </Link>
        </>
      ) : (
        <p className="px-2.5 py-1 text-[12px] text-faint">
          What Associate does for you shows here.
        </p>
      )}

      <Heading>Recents</Heading>
      {associate.length ? (
        <ChatLinks
          chats={associate}
          base="/persona/c"
          pathname={pathname}
          limit={8}
        />
      ) : (
        <p className="px-2.5 py-1 text-[12px] text-faint">No chats yet.</p>
      )}

      <Heading onClick={() => setAssistOpen(!assistOpen)} open={assistOpen}>
        Recent Assists{assist.length ? ` · ${assist.length}` : ""}
      </Heading>
      {assistOpen ? (
        <>
          {assist.length ? (
            <ChatLinks
              chats={assist}
              base="/persona/assist/c"
              pathname={pathname}
              limit={8}
            />
          ) : (
            <p className="px-2.5 py-1 text-[12px] text-faint">
              Chats from the Assist button show here.
            </p>
          )}
          <Link
            href="/persona/assist"
            className="px-2.5 py-1 text-[12px] text-faint hover:text-ink"
          >
            All Assists
          </Link>
        </>
      ) : null}
    </nav>
  );
}
