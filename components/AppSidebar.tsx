"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { openMyDemo } from "@/app/(app)/demo/actions";
import { logoutAction } from "@/app/login/actions";
import { openCommandPalette } from "@/components/CommandPalette";
import {
  groupForPath,
  NAV_GROUPS,
  NAVIGATION,
  type NavGroup,
  type NavSection,
} from "@/lib/navigation";
import {
  sectionChoicesCookie,
  sectionOpen,
  SECTIONS_COOKIE,
  WIDE_COOKIE,
  type SectionChoices,
} from "@/lib/sidebar";

function cn(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.6]"
      aria-hidden="true"
    >
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const itemClass = (active: boolean) =>
  cn(
    "flex items-center gap-3 rounded-lg px-3 py-[7px] text-[14px] transition-colors",
    active
      ? "bg-side-active text-side-ink"
      : "text-side-ink/80 hover:bg-side-hover hover:text-side-ink",
  );

const STORAGE_KEY = "flowstate.sidebar.group";

type SidebarUser = { name: string; role: string; agency: string; /** In their own demo. */ demo: boolean };

const CHEVRON = "M6 9l6 6 6-6";
const COLLAPSE_ICON = "M4 4h16v16H4zM9 4v16M15 10l-2 2 2 2";
const EXPAND_ICON = "M4 4h16v16H4zM9 4v16M13 10l2 2-2 2";

function saveCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

/** Which categories someone has opened or folded in the wide sidebar, remembered in a cookie. */
function useSectionChoices(initial: SectionChoices) {
  const [choices, setChoices] = useState<SectionChoices>(initial);
  const toggle = useCallback((title: string, openNow: boolean) => {
    setChoices((prev) => {
      const next = { ...prev, [title]: !openNow };
      saveCookie(SECTIONS_COOKIE, sectionChoicesCookie(next));
      return next;
    });
  }, []);
  return { choices, toggle };
}

/** The sidebar's lists, shared by the desktop sidebar and the phone drawer. */
function SidebarBody({
  user,
  closeButton,
  choices,
  toggleSection,
}: {
  user: SidebarUser;
  closeButton?: React.ReactNode;
  choices: SectionChoices;
  toggleSection: (title: string, openNow: boolean) => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => navActive(pathname, href);

  // Open on the list the current page belongs to; otherwise the last one used.
  const [group, setGroup] = useState<NavGroup>(
    () => groupForPath(pathname) ?? "flowstate",
  );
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
      <Link
        key={section.title}
        href={section.href}
        aria-current={isActive(section.href) ? "page" : undefined}
        className={itemClass(isActive(section.href))}
      >
        <Icon d={section.icon} />
        {section.title}
      </Link>
    ) : (
      // A category carries the icon; its pages sit under it, indented, without
      // one. Clicking the category folds its pages away (as in Pleasant).
      <CategorySection
        key={section.title}
        section={section}
        choices={choices}
        onToggle={toggleSection}
        isActive={isActive}
      />
    );

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-2 px-3">
        <Link
          href="/watchboard"
          className="font-serif text-[26px] leading-none tracking-[-0.01em]"
        >
          Flowstate
        </Link>
        {closeButton ?? (
          <span className="rounded-full border border-side-line px-2 py-0.5 text-[10px] text-side-muted">
            Beta
          </span>
        )}
      </div>

      <button
        type="button"
        data-closes-menu
        onClick={openCommandPalette}
        className="mx-1 mb-3 flex items-center gap-2 rounded-lg border border-side-line px-3 py-[7px] text-left text-[13px] text-side-muted transition-colors hover:bg-side-hover hover:text-side-ink"
      >
        <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />
        <span className="flex-1">Search…</span>
        <kbd className="hidden rounded border border-side-line px-1.5 text-[10px] lg:inline">
          ⌘K
        </kbd>
      </button>

      <div className="mb-4">
        {NAVIGATION.filter((s) => s.pinned === "top" && visible(s)).map(
          renderSection,
        )}
      </div>

      <div
        role="tablist"
        aria-label="Sidebar list"
        className="mx-1 grid grid-cols-3 gap-1 rounded-xl bg-side-hover p-1"
      >
        {NAV_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={group === g.id}
            onClick={() => choose(g.id)}
            className={cn(
              "rounded-lg px-1 py-1.5 text-[12px] transition-colors",
              group === g.id
                ? "bg-side-active text-side-ink"
                : "text-side-muted hover:text-side-ink",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="mt-2">
        {NAVIGATION.filter((s) => s.group === group && visible(s)).map(
          renderSection,
        )}
      </div>

      <div className="mt-auto pt-6">
        {NAVIGATION.filter((s) => s.pinned === "bottom" && visible(s)).map(
          renderSection,
        )}
        <div className="mt-6 flex items-center gap-3 border-t border-side-line px-3 pt-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-side-active text-[13px]">
            {user.name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]">{user.name}</p>
            <p className="truncate text-[12px] text-side-muted">
              {user.agency}
            </p>
          </div>
          {user.role === "ADMIN" && !user.demo ? (
            <form action={openMyDemo}>
              <button
                type="submit"
                title="Open a demo organisation of your own, with made-up people"
                className="text-[12px] text-side-muted hover:text-side-ink"
              >
                Demo
              </button>
            </form>
          ) : null}
          <form action={logoutAction}>
            <button
              type="submit"
              title="Sign out"
              className="text-[12px] text-side-muted hover:text-side-ink"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

function CategorySection({
  section,
  choices,
  onToggle,
  isActive,
}: {
  section: NavSection;
  choices: SectionChoices;
  onToggle: (title: string, openNow: boolean) => void;
  isActive: (href: string) => boolean;
}) {
  const holdsActive = section.items?.some((i) => isActive(i.href)) ?? false;
  const open = sectionOpen(choices, section.title, holdsActive);
  const listId = `nav-${section.title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className={open ? "mt-4" : "mt-1"}>
      <button
        type="button"
        onClick={() => onToggle(section.title, open)}
        aria-expanded={open}
        aria-controls={listId}
        className="mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-[5px] text-left text-[14px] font-medium text-side-ink transition-colors hover:bg-side-hover"
      >
        <Icon d={section.icon} />
        <span className="flex-1">{section.title}</span>
        {holdsActive && !open ? (
          <span
            className="h-1.5 w-1.5 rounded-full bg-side-ink"
            title="You are on a page in here"
          />
        ) : null}
        <svg
          viewBox="0 0 24 24"
          className={cn(
            "h-3.5 w-3.5 shrink-0 fill-none stroke-current stroke-[1.6] text-side-muted transition-transform duration-150",
            !open && "-rotate-90",
          )}
          aria-hidden="true"
        >
          <path d={CHEVRON} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div id={listId} className="ml-[19px] border-l border-side-line pl-2">
          {section.items?.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={itemClass(isActive(item.href))}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Each icon carries its name underneath, so it reads without hovering.
const railButton = (active: boolean) =>
  cn(
    "relative flex w-[76px] flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 transition-colors",
    active &&
      "before:absolute before:-left-[6px] before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-side-ink",
    active
      ? "bg-side-active text-side-ink"
      : "text-side-ink/70 hover:bg-side-hover hover:text-side-ink",
  );

/**
 * Icon-only sidebar, the default (D55). Every list is shown at once, divided
 * by a line; each category opens a fly-out with its pages on hover, focus or
 * click.
 */
function RailLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="max-w-full truncate text-[10.5px] leading-none tracking-[0.01em]">
      {children}
    </span>
  );
}

function RailBody({
  user,
  onExpand,
}: {
  user: SidebarUser;
  onExpand: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => navActive(pathname, href);
  const visible = (s: NavSection) => !s.adminOnly || user.role === "ADMIN";
  const [fly, setFly] = useState<{ title: string; top: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setFly(null), 150);
  };
  const openFor = (section: NavSection, target: HTMLElement) => {
    cancelClose();
    const rect = target.getBoundingClientRect();
    const height = 48 + (section.items?.length ?? 0) * 36;
    setFly({
      title: section.title,
      top: Math.max(8, Math.min(rect.top - 6, window.innerHeight - height - 8)),
    });
  };

  useEffect(() => setFly(null), [pathname]);
  useEffect(() => cancelClose, []);

  const renderRail = (section: NavSection) => {
    if (section.href) {
      return (
        <Link
          key={section.title}
          href={section.href}
          title={section.title}
          aria-current={isActive(section.href) ? "page" : undefined}
          className={railButton(isActive(section.href))}
        >
          <Icon d={section.icon} />
          <RailLabel>{section.title}</RailLabel>
        </Link>
      );
    }
    const holdsActive = section.items?.some((i) => isActive(i.href)) ?? false;
    const isOpen = fly?.title === section.title;
    return (
      <div
        key={section.title}
        onMouseLeave={scheduleClose}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            scheduleClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setFly(null);
        }}
      >
        <button
          type="button"
          aria-expanded={isOpen}
          onMouseEnter={(e) => openFor(section, e.currentTarget)}
          onFocus={(e) => openFor(section, e.currentTarget)}
          onClick={(e) => openFor(section, e.currentTarget)}
          className={railButton(holdsActive)}
        >
          <Icon d={section.icon} />
          <RailLabel>{section.title}</RailLabel>
        </button>
        {isOpen ? (
          <div
            onMouseEnter={cancelClose}
            style={{ top: fly.top }}
            className="fixed left-[94px] z-40 w-56 rounded-xl border border-side-line bg-side p-1.5 text-side-ink shadow-2xl"
          >
            <p className="px-3 pb-1 pt-1.5 text-[11px] uppercase tracking-wider text-side-muted">
              {section.title}
            </p>
            {section.items?.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setFly(null)}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={itemClass(isActive(item.href))}
              >
                {item.label}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <Link
        href="/watchboard"
        aria-label="Flowstate"
        title="Flowstate"
        className="mb-5 flex h-9 w-9 items-center justify-center rounded-[10px] bg-side-ink font-serif text-[21px] leading-none text-side shadow-[inset_0_-2px_0_rgba(0,0,0,0.12)] transition-transform hover:scale-105"
      >
        F
      </Link>
      {/* Expand sits at the top, where people look for it. */}
      <button
        type="button"
        onClick={onExpand}
        aria-label="Expand sidebar"
        title="Expand sidebar: show names and pages (⌘\)"
        className={railButton(false)}
      >
        <Icon d={EXPAND_ICON} />
        <RailLabel>Expand</RailLabel>
      </button>
      <button
        type="button"
        onClick={openCommandPalette}
        aria-label="Search"
        title="Search (⌘K)"
        className={cn(railButton(false), "mb-2")}
      >
        <Icon d={SEARCH_ICON} />
        <RailLabel>Search</RailLabel>
      </button>
      <div className="flex flex-col items-center gap-1">
        {NAVIGATION.filter((s) => s.pinned === "top" && visible(s)).map(
          renderRail,
        )}
      </div>
      {NAV_GROUPS.map((g) => {
        const sections = NAVIGATION.filter(
          (s) => s.group === g.id && visible(s),
        );
        if (sections.length === 0) return null;
        return (
          <div
            key={g.id}
            role="group"
            aria-label={g.label}
            className="flex flex-col items-center gap-1"
          >
            <span className="my-2 h-px w-6 bg-side-line" aria-hidden="true" />
            {sections.map(renderRail)}
          </div>
        );
      })}
      <div className="mt-auto flex flex-col items-center gap-1 pt-6">
        {NAVIGATION.filter((s) => s.pinned === "bottom" && visible(s)).map(
          renderRail,
        )}
        <span
          title={`${user.name} · ${user.agency}`}
          className="mt-3 flex h-8 w-8 items-center justify-center rounded-md bg-side-active text-[13px]"
        >
          {user.name.charAt(0)}
        </span>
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
/** Persona's home holds its own chats; its other pages are their own items. */
function navActive(pathname: string, href: string) {
  if (href === "/persona")
    return pathname === href || pathname.startsWith("/persona/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({
  user,
  initialWide,
  initialSections,
}: {
  user: SidebarUser;
  initialWide: boolean;
  initialSections: SectionChoices;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(initialWide);
  const { choices, toggle: toggleSection } = useSectionChoices(initialSections);

  const toggleWide = useCallback(() => {
    setWide((w) => {
      saveCookie(WIDE_COOKIE, w ? "0" : "1");
      return !w;
    });
  }, []);

  // ⌘\ / Ctrl+\ collapses or expands the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleWide();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleWide]);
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
      {wide ? (
        <nav
          aria-label="Main"
          className="sticky top-0 hidden h-screen print:!hidden w-[260px] shrink-0 flex-col overflow-y-auto bg-side px-4 py-7 text-side-ink lg:flex"
        >
          <SidebarBody
            user={user}
            choices={choices}
            toggleSection={toggleSection}
            closeButton={
              <span className="flex items-center gap-1">
                <span className="rounded-full border border-side-line px-2 py-0.5 text-[10px] text-side-muted">
                  Beta
                </span>
                <button
                  type="button"
                  onClick={toggleWide}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar (⌘\)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-side-muted hover:bg-side-hover hover:text-side-ink"
                >
                  <Icon d={COLLAPSE_ICON} />
                </button>
              </span>
            }
          />
        </nav>
      ) : (
        <nav
          aria-label="Main"
          className="sticky top-0 hidden h-screen print:!hidden w-[88px] shrink-0 flex-col items-center overflow-y-auto bg-side py-6 text-side-ink lg:flex"
        >
          <RailBody user={user} onExpand={toggleWide} />
        </nav>
      )}

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-side print:hidden px-4 py-3 text-side-ink lg:hidden">
        <Link href="/watchboard" className="min-w-0 leading-tight">
          <span className="block font-serif text-[22px] leading-none">
            Flowstate
          </span>
          <span className="block truncate text-[11px] text-side-muted">
            {user.agency}
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-side-line hover:bg-side-hover"
          >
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
          <div
            className="absolute inset-0 bg-ink/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={drawer}
            id="phone-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col overflow-y-auto bg-side px-4 py-6 text-side-ink shadow-2xl"
            onClick={(e) => {
              // Following a link closes the drawer; switching lists keeps it open.
              if ((e.target as HTMLElement).closest("a, [data-closes-menu]"))
                setOpen(false);
            }}
          >
            <SidebarBody
              user={user}
              choices={choices}
              toggleSection={toggleSection}
              closeButton={
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-side-muted hover:bg-side-hover hover:text-side-ink"
                >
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
