import assert from "node:assert/strict";
import { test } from "node:test";

import { NAVIGATION, pagesFor, QUICK_ACTIONS } from "./navigation";
import { canAccess } from "./permissions";

test("the ⌘K palette offers a coordinator no admin pages", () => {
  const pages = pagesFor("COORDINATOR");
  assert.ok(pages.length > 5);
  for (const p of pages)
    assert.ok(
      canAccess("COORDINATOR", p.href),
      `${p.href} is open to coordinators`,
    );
  for (const a of QUICK_ACTIONS.filter((x) => !x.adminOnly))
    assert.ok(
      canAccess("COORDINATOR", a.href),
      `${a.label} is open to coordinators`,
    );
  assert.ok(pagesFor("ADMIN").some((p) => p.href === "/account/integrations"));
});

test("every quick action goes to a built page", () => {
  const built = new Set(
    NAVIGATION.flatMap((s) => [
      s.built ? s.href : undefined,
      ...(s.items ?? []).filter((i) => i.built).map((i) => i.href),
    ]),
  );
  const under = (href: string) =>
    [...built].some((b) => b && href.startsWith(`${b}/`));
  for (const a of QUICK_ACTIONS) {
    const path = a.href.split("?")[0];
    assert.ok(built.has(path) || under(path), `${a.label} → ${a.href}`);
  }
});
