import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { makeBuilderInvite } from "../../src/lib/builder-invites";

/**
 * One sign-in, two companies: Switch company keeps your spot in each. First visit to the other company
 * lands on the same page (or the dashboard, from a job of this one); switching back returns to where you were.
 * Its own throwaway email (flows-…@example.test): removed with the rest by cleanup.ts.
 */

const EMAIL = "flows-switch@example.test";

function lastEmailTo(to: string, since: string) {
  const dir = path.join(process.cwd(), ".outbox");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { to: string; at: string; text: string })
    .filter((m) => m.to === to && m.at > since)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
}

test("Switch company keeps your spot in each company", async ({ page }) => {
  // A builder with a company…
  const since = new Date().toISOString();
  const invite = await makeBuilderInvite({ email: EMAIL, name: "Sam Switch", companyName: "Flow Switch One" });
  await page.goto(`/signup?invite=${encodeURIComponent(invite)}`);
  await page.locator("[name=companyName]").fill("Flow Switch One");
  await page.locator("[name=name]").fill("Sam Switch");
  await page.locator("[name=password]").fill("flow-test-password-2026");
  await page.locator("[name=sampleJob]").uncheck();
  await page.locator("[name=terms]").check();
  await page.locator("form button[type=submit]").click();
  await expect.poll(() => lastEmailTo(EMAIL, since)?.text ?? "").toContain("/verify?token=");
  const link = /https?:\/\/[^\s]+\/verify\?token=[^\s]+/.exec(lastEmailTo(EMAIL, since).text)![0];
  await page.goto(new URL(link).pathname + new URL(link).search);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard/);

  // …adds a second one (and lands in it).
  await page.goto("/companies/new");
  await page.locator("[name=companyName]").fill("Flow Switch Two");
  await page.locator("[name=sampleJob]").uncheck();
  await page.locator("main [name=terms]").check();
  await page.getByRole("button", { name: "Create company" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  const switchTo = async (name: string) => {
    await page.locator("header summary[title='Switch company']").click();
    await page.locator("header").getByRole("button", { name, exact: true }).click();
    await expect(page.locator("header summary[title='Switch company']")).toContainText(name);
  };

  // In Two, on Cost codes → One for the first time: the same page.
  await page.goto("/settings/cost-codes");
  await switchTo("Flow Switch One");
  await expect(page).toHaveURL(/\/settings\/cost-codes$/);

  // In One, on the Leads list (as a list) → back to Two: where they left it (Cost codes).
  await page.goto("/leads?view=list");
  await switchTo("Flow Switch Two");
  await expect(page).toHaveURL(/\/settings\/cost-codes$/);

  // → One again: its spot, search and all.
  await switchTo("Flow Switch One");
  await expect(page).toHaveURL(/\/leads\?view=list$/);
});
