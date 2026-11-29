import { expect, test } from "@playwright/test";
import { safeNext } from "../lib/safe-next";

// No browser or running stack needed: npx playwright test e2e/safe-next.spec.ts

test("off-site next values fall back to /home", () => {
  for (const v of ["/.//evil.example", "/%2e//evil.example", "/a/..//evil.example", "//evil.example", "https://evil.example", "/\\evil.example"]) {
    expect(safeNext(v), v).toBe("/home");
  }
});

test("same-site paths come back unchanged", () => {
  for (const v of ["/chat/1?x=1", "/search?q=a%20b", "/journal/2026-11-04"]) expect(safeNext(v)).toBe(v);
});
