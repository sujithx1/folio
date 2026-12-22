import { expect, test } from "@playwright/test";

const stamp = Date.now();
const email = `e2e-${stamp}@folio.local`;

test("sign up, create a page, write, reload, and publish it", async ({ page, browser }) => {
  // Sign up
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Eve Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();

  // First workspace
  await expect(page.getByText("Create a workspace")).toBeVisible();
  await page.getByLabel("Workspace name").fill(`E2E ${stamp}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Page title")).toHaveValue("Getting started");

  // A new page with a title and some text
  const firstUrl = page.url();
  await page.getByRole("button", { name: "New page" }).click();
  await expect(page).not.toHaveURL(firstUrl);
  const title = page.getByLabel("Page title");
  await expect(title).toHaveValue("");
  await title.fill("Launch checklist");
  await title.press("Enter");
  await page.keyboard.type("Ship the first version of Folio");
  await expect(page.locator("aside").getByText("Launch checklist")).toBeVisible();

  // Survives a reload (saved on the server, not only in the browser)
  await page.waitForTimeout(2500);
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))));
  await page.reload();
  await expect(page.getByText("Ship the first version of Folio")).toBeVisible();

  // Search finds it
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("first version");
  await expect(page.getByRole("option", { name: /Launch checklist/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Publish and open the link signed out
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("switch").last().click();
  const url = await page.locator("input[readonly]").inputValue();
  expect(url).toContain("/s/");
  const anon = await browser.newContext();
  const pub = await anon.newPage();
  await pub.goto(url);
  await expect(pub.getByRole("heading", { name: "Launch checklist" })).toBeVisible();
  await expect(pub.getByText("Ship the first version of Folio")).toBeVisible();
  await anon.close();
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});
