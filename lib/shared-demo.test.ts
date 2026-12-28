import assert from "node:assert/strict";
import { test } from "node:test";

import { sharedDemoRefused } from "./constants";

test("the shared demo sign-in is refused in production only", () => {
  const was = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = "production";
    assert.ok(sharedDemoRefused("Admin@Flowstate.demo"));
    assert.ok(!sharedDemoRefused("you-1@demo.invalid"), "an admin's own demo still opens");
    assert.ok(!sharedDemoRefused("someone@agency.example"));
    process.env.VERCEL_ENV = "preview";
    assert.ok(!sharedDemoRefused("admin@flowstate.demo"));
  } finally {
    if (was === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = was;
  }
});
