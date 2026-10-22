import { expect, test, type Page } from "@playwright/test";

// Covers the account flows end to end, plus the screens they lead to. No model calls, so it is fast and stable.

const BACKEND = process.env.E2E_BACKEND_URL ?? "http://127.0.0.1:8008";
const DEMO = { email: "ayesha@lifelog.dev", password: "lifelog-demo-2026" }; // hammad has a local password of his own

async function linkFromOutbox(email: string, kind: "verify" | "reset") {
  const mails = (await (await fetch(`${BACKEND}/dev/outbox?email=${encodeURIComponent(email)}`)).json()) as { body: string }[];
  const match = mails.map((m) => m.body.match(new RegExp(`/${kind}\\?token=([\\w-]+)`))).find(Boolean);
  if (!match) throw new Error(`no ${kind} email for ${email}`);
  return `/${kind}?token=${match[1]}`;
}

// Fields by name, visible only: Next keeps recently visited pages mounted (hidden) for instant back navigation.
const field = (page: Page, name: string) => page.locator(`input[name="${name}"]:visible`);

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/signin");
  await field(page, "email").fill(email);
  await field(page, "password").fill(password);
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/home/); // signed in before moving on
}

test("signed-out visitors are sent to sign in, then back where they were going", async ({ page }) => {
  await page.goto("/notifications");
  await expect(page).toHaveURL(/\/signin\?next=%2Fnotifications/);
  await field(page, "email").fill(DEMO.email);
  await field(page, "password").fill("definitely not it");
  await page.click("button[type=submit]");
  await expect(page.getByText("Email or password is wrong.")).toBeVisible();
  await expect(field(page, "email")).toHaveValue(DEMO.email); // what was typed survives the error
  await field(page, "password").fill(DEMO.password);
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
});

test("session cookies are httpOnly and invisible to page scripts", async ({ page, context }) => {
  await signIn(page, DEMO.email, DEMO.password);
  const cookies = await context.cookies();
  for (const name of ["ll_access", "ll_refresh"]) {
    expect(cookies.find((c) => c.name === name)?.httpOnly).toBe(true);
  }
  expect(await page.evaluate(() => document.cookie)).not.toContain("ll_");
});

test("chats list and an open chat", async ({ page }) => {
  await signIn(page, DEMO.email, DEMO.password);
  await page.goto("/chat");
  const chats = page.locator("aside[aria-label='Your chats'] li a");
  await expect(chats.first()).toBeVisible();
  expect(await chats.count()).toBeGreaterThan(10);
  await chats.first().click();
  await expect(page).toHaveURL(/\/chat\/\d+/);
  await expect(page.locator("textarea:visible")).toHaveCount(1); // one composer showing, even with old pages kept
});

test("sign up, confirm email, sign out, reset the password with a one-time link", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/signup");
  await field(page, "name").fill("Test person");
  await field(page, "email").fill(email);
  await field(page, "password").fill("a long enough password");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByText("so you can always get back into your journal")).toBeVisible();

  await page.goto(await linkFromOutbox(email, "verify"));
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText("Your email is confirmed.")).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/signin/);
  await page.goto("/journal");
  await expect(page).toHaveURL(/\/signin/);

  await page.goto("/forgot");
  await field(page, "email").fill(email);
  await page.click("button[type=submit]");
  await expect(page.getByText("a reset link is on its way")).toBeVisible();
  const reset = await linkFromOutbox(email, "reset");
  await page.goto(reset);
  await field(page, "password").fill("my brand new password");
  await field(page, "confirm").fill("my brand new password");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/home/);

  await page.goto(reset); // the same link a second time
  await field(page, "password").fill("another new password");
  await field(page, "confirm").fill("another new password");
  await page.click("button[type=submit]");
  await expect(page.getByText("expired or was already used")).toBeVisible();
});
