import assert from "node:assert/strict";
import { test } from "node:test";

import {
  sectionChoices,
  sectionChoicesCookie,
  sectionOpen,
  startsWide,
} from "./sidebar";

test("the icon sidebar is the default; wide only once chosen", () => {
  assert.equal(startsWide(undefined), false);
  assert.equal(startsWide("0"), false);
  assert.equal(startsWide("1"), true);
});

test("categories show folded unless they hold the current page or were opened", () => {
  assert.equal(sectionOpen({}, "Shifts", false), false);
  assert.equal(sectionOpen({}, "Shifts", true), true);
  assert.equal(sectionOpen({ Shifts: true }, "Shifts", false), true);
  assert.equal(sectionOpen({ Shifts: false }, "Shifts", true), false);
});

test("choices survive the cookie", () => {
  const choices = { Workforce: true, Office: false };
  assert.deepEqual(
    sectionChoices(encodeURIComponent(sectionChoicesCookie(choices))),
    choices,
  );
  assert.deepEqual(sectionChoices(undefined), {});
});
