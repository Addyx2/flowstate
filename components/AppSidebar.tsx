"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { logoutAction } from "@/app/login/actions";
import { openCommandPalette } from "@/components/CommandPalette";
import { groupForPath, NAV_GROUPS, NAVIGATION, type NavGroup, type NavSection } from "@/lib/navigation";

function cn(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.6]" aria-hidden="true">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const itemClass = (active: boolean) =>
  cn(
    "flex items-center gap-3 rounded-lg px-3 py-[7px] text-[14px] transition-colors",
    active ? "bg-side-active text-side-ink" : "text-side-ink/80 hover:bg-side-hover hover:text-side-ink",
  );

const STORAGE_KEY = "flowstate.sidebar.group";

type SidebarUser = { name: string; role: string; agency: string };

/** The sidebar's lists, shared by the desktop sidebar and the phone drawer. */
function SidebarBody({ user, closeButton }: { user: SidebarUser; closeButton?: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  // Open on the list the current page belongs to; otherwise the last one used.
  const [group, setGroup] = useState<NavGroup>(() => groupForPath(pathname) ?? "flowstate");
  useEffect(() => {
    const fromPath = groupForPath(pathname);
    if (fromPath) {
      setGroup(fromPath);
      return;
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as NavGroup | null;
      if (saved && NAV_GROUPS.some((g) => g.id === saved)) setGroup(saved);
    } catch {
      // storage unavailable: keep the default
    }
  }, [pathname]);

  const choose = (g: NavGroup) => {
    setGroup(g);
    try {
      localStorage.setItem(STORAGE_KEY, g);
    } catch {
      // storage unavailable: the choice lasts for this page only
    }
  };

  const visible = (s: NavSection) => !s.adminOnly || user.role === "ADMIN";

  const renderSection = (section: NavSection) =>
    section.href ? (
      <Link key={section.title} href={section.href} aria-current={isActive(section.href) ? "page" : undefined} className={itemClass(isActive(section.href))}>
        <Icon d={section.icon} />
        {section.title}
      </Link>
    ) : (
      // A category carries the icon; its pages sit under it, indented, without one.
      <div key={section.title} className="mt-5">
        <p className="mb-1 flex items-center gap-3 px-3 py-[5px] text-[14px] font-medium text-side-ink">
          <Icon d={section.icon} />
          {section.title}
        </p>
        <div className="ml-[19px] border-l border-side-line pl-2">
          {section.items?.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined} className={itemClass(isActive(item.href))}>
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    );

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-2 px-3">
        <Link href="/watchboard" className="font-serif text-[26px] leading-none tracking-[-0.01em]">
          Flowstate
        </Link>
        {closeButton ?? <span className="rounded-full border border-side-line px-2 py-0.5 text-[10px] text-side-muted">Prototype</span>}
      </div>

      <button
        type="button"
        data-closes-menu
        onClick={openCommandPalette}
        className="mx-1 mb-3 flex items-center gap-2 rounded-lg border border-side-line px-3 py-[7px] text-left text-[13px] text-side-muted transition-colors hover:bg-side-hover hover:text-side-ink"
      >
        <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />
        <span className="flex-1">Search…</span>
        <kbd className="hidden rounded border border-side-line px-1.5 text-[10px] lg:inline">⌘K</kbd>
      </button>

      <div className="mb-4">{NAVIGATION.filter((s) => s.pinned === "top" && visible(s)).map(renderSection)}</div>

      <div role="tablist" aria-label="Sidebar list" className="mx-1 grid grid-cols-3 gap-1 rounded-xl bg-side-hover p-1">
        {NAV_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={group === g.id}
            onClick={() => choose(g.id)}
            className={cn(
              "rounded-lg px-1 py-1.5 text-[12px] transition-colors",
              group === g.id ? "bg-side-active text-side-ink" : "text-side-muted hover:text-side-ink",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="mt-2">{NAVIGATION.filter((s) => s.group === group && visible(s)).map(renderSection)}</div>

      <div className="mt-auto pt-6">
        {NAVIGATION.filter((s) => s.pinned === "bottom" && visible(s)).map(renderSection)}
        <div className="mt-6 flex items-center gap-3 border-t border-side-line px-3 pt-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-side-active text-[13px]">{user.name.charAt(0)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">{user.name}</p>
            <p className="truncate text-[12px] text-side-muted">{user.agency}</p>
          </div>
          <form action={logoutAction}>
            <button type="submit" title="Sign out" className="text-[12px] text-side-muted hover:text-side-ink">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

const MENU_ICON = "M4 7h16M4 12h16M4 17h16";
const SEARCH_ICON = "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5";

/**
 * The sidebar on laptops and up; on phones and tablets a top bar with search
 * and a menu that opens the same lists in a drawer.
 */
export function AppSidebar({ user }: { user: SidebarUser }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);

  // Close on navigation.
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const button = menuButton.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      button?.focus();
    };
  }, [open]);

  return (
    <>
      <nav aria-label="Main" className="sticky top-0 hidden h-screen print:!hidden w-[260px] shrink-0 flex-col overflow-y-auto bg-side px-4 py-7 text-side-ink lg:flex">
        <SidebarBody user={user} />
      </nav>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-side print:hidden px-4 py-3 text-side-ink lg:hidden">
        <Link href="/watchboard" className="min-w-0 leading-tight">
          <span className="block font-serif text-[22px] leading-none">Flowstate</span>
          <span className="block truncate text-[11px] text-side-muted">{user.agency}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={openCommandPalette} aria-label="Search" className="flex h-10 w-10 items-center justify-center rounded-lg border border-side-line hover:bg-side-hover">
            <Icon d={SEARCH_ICON} />
          </button>
          <button
            ref={menuButton}
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="phone-menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-side-line hover:bg-side-hover"
          >
            <Icon d={MENU_ICON} />
          </button>
        </div>
      </header>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            ref={drawer}
            id="phone-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col overflow-y-auto bg-side px-4 py-6 text-side-ink shadow-2xl"
            onClick={(e) => {
              // Following a link closes the drawer; switching lists keeps it open.
              if ((e.target as HTMLElement).closest("a, [data-closes-menu]")) setOpen(false);
            }}
          >
            <SidebarBody
              user={user}
              closeButton={
                <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded-lg text-side-muted hover:bg-side-hover hover:text-side-ink">
                  ✕
                </button>
              }
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
