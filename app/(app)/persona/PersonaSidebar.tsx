"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { cn } from "@/components/ui";

type Chat = { id: string; title: string; pinned: boolean };

const row = (active: boolean) =>
  cn(
    "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[14px] transition-colors",
    active
      ? "bg-card font-medium text-ink shadow-sm"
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
    "flex w-full items-center gap-1 px-2.5 pb-1 pt-6 text-left text-[13px] font-medium text-muted";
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
              <span className="text-[12px] text-faint">Pinned</span>
            ) : null}
          </Link>
        );
      })}
      {chats.length > limit ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="block px-2.5 py-1.5 text-left text-[13px] text-muted hover:text-ink"
        >
          {all ? "Show less" : `Show ${chats.length - limit} more`}
        </button>
      ) : null}
    </>
  );
}

const PAGES = [
  {
    href: "/persona/rounds",
    label: "Rounds",
    d: "M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2",
  },
  {
    href: "/persona/associate",
    label: "Routines and watches",
    d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  },
  {
    href: "/persona/efficiency",
    label: "Efficiency",
    d: "M4 19V5M4 19h16M8 15l3-4 3 2 5-6",
  },
  {
    href: "/persona/memory",
    label: "Memory",
    d: "M6 4h12v16l-6-4-6 4z",
  },
  { href: "/persona/pushbots", label: "Pushbots", d: "M4 5h16v11H8l-4 4z" },
];

/** Persona's side panel, laid out like Claude's; on phones, a bar whose menu holds the same links. */
export function PersonaSidebar({
  associate,
  assist,
}: {
  associate: Chat[];
  assist: Chat[];
}) {
  const pathname = usePathname();
  const [assistOpen, setAssistOpen] = useState(
    pathname.startsWith("/persona/assist"),
  );
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [pathname]);
  const is = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const here =
    PAGES.find((p) => is(p.href))?.label ??
    (is("/persona/assist") ? "Assist chats" : "Associate");

  const links = (
    <>
      <Link
        href="/persona"
        onClick={() => setMenu(false)}
        className="mb-2 flex min-h-10 items-center gap-2.5 rounded-lg border border-line bg-card px-2.5 text-[14px] font-medium text-ink hover:border-faint"
      >
        <Glyph d="M12 5v14M5 12h14" />
        New chat
      </Link>
      {PAGES.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={is(p.href) ? "page" : undefined}
          className={row(is(p.href))}
        >
          <Glyph d={p.d} />
          {p.label}
        </Link>
      ))}

      <Heading>Recents</Heading>
      {associate.length ? (
        <ChatLinks
          chats={associate}
          base="/persona/c"
          pathname={pathname}
          limit={12}
        />
      ) : (
        <p className="px-2.5 py-1 text-[13px] text-muted">
          Your chats with Associate appear here.
        </p>
      )}

      <Heading onClick={() => setAssistOpen(!assistOpen)} open={assistOpen}>
        Recent Assists
      </Heading>
      {assistOpen ? (
        <>
          <ChatLinks
            chats={assist}
            base="/persona/assist/c"
            pathname={pathname}
            limit={8}
          />
          <Link
            href="/persona/assist"
            className="block px-2.5 py-1.5 text-[13px] text-muted hover:text-ink"
          >
            {assist.length ? "All Assists" : "None yet. What is Assist?"}
          </Link>
        </>
      ) : null}
    </>
  );

  return (
    <>
      <nav
        aria-label="Persona"
        className="sticky top-0 hidden h-dvh w-[260px] shrink-0 overflow-y-auto border-r border-line bg-subtle/60 px-2.5 py-5 lg:block"
      >
        <Link
          href="/persona"
          className="block px-2.5 pb-3 font-serif text-[20px] text-ink"
        >
          Persona
        </Link>
        {links}
      </nav>
      <nav
        aria-label="Persona"
        className="relative border-b border-line bg-subtle/60 lg:hidden"
      >
        <button
          type="button"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
          className="flex min-h-11 w-full items-center justify-between px-5 text-left text-[14px]"
        >
          <span>
            <span className="text-muted">Persona · </span>
            <span className="font-medium text-ink">{here}</span>
          </span>
          <svg
            viewBox="0 0 24 24"
            className={cn("h-4 w-4 transition-transform", menu && "rotate-180")}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {menu ? (
          <div className="absolute inset-x-0 top-full z-30 max-h-[70dvh] overflow-y-auto border-b border-line bg-canvas px-3 py-3 shadow-xl">
            {links}
          </div>
        ) : null}
      </nav>
    </>
  );
}
