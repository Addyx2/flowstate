// Sidebar preferences live in cookies so the server draws the right sidebar
// on first paint (no flash of the wide one). Shared by the server layout and
// the client sidebar, so this file must stay free of "use client".
//
// The icon-only sidebar is the default (D55): the wide one shows only once
// someone expands it, and that choice is remembered.
export const WIDE_COOKIE = "flowstate_nav_wide";
export const CLOSED_COOKIE = "flowstate_nav_closed";

export const startsWide = (value: string | undefined) => value === "1";
export const closedSections = (value: string | undefined) => (value ? decodeURIComponent(value).split(",").filter(Boolean) : []);
