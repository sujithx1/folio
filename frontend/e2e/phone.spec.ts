import { expect, test } from "@playwright/test";

const stamp = Date.now();
const email = `e2e-phone-${stamp}@folio.local`;

// A phone-sized touch screen: Folio shows its home screen, then one page at a time.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("on a phone: home screen, new page, back, search, page menu", async ({ page }) => {
  // Sign up and create the first workspace
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Pia Phone");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).tap();
  await expect(page.getByText("Create a workspace")).toBeVisible();
  await page.getByLabel("Workspace name").fill(`Phone ${stamp}`);
  await page.getByRole("button", { name: "Continue" }).tap();

  // The home screen, not a page: the workspace, its pages, and no sidebar
  const home = page.getByRole("button", { name: /Switch workspace/ });
  await expect(home).toBeVisible();
  await expect(page.getByRole("link", { name: "Getting started" })).toBeVisible();
  await expect(page.locator("aside")).toHaveCount(0);

  // The compose button makes a page and opens it
  await page.getByRole("button", { name: "New page", exact: true }).tap();
  const title = page.getByLabel("Page title");
  await expect(title).toHaveValue("");
  await title.fill("Packing list");
  await title.press("Enter");
  // Return moves into the body, also when the editor was still loading as it was pressed
  await expect(page.locator(".bn-editor")).toBeFocused();
  await page.keyboard.type("Passport and charger");

  // Back lands on the home screen, where the new page now is
  await page.getByRole("button", { name: "Back" }).tap();
  await expect(home).toBeVisible();
  await expect(page.getByRole("link", { name: "Packing list" }).first()).toBeVisible();

  // Search is a full screen; a result opens the page
  await page.getByRole("button", { name: /^Search / }).tap();
  const search = page.getByRole("dialog", { name: "Search" });
  await search.getByLabel("Search pages").fill("Packing");
  await search.getByRole("button", { name: /Packing list/ }).tap();
  await expect(title).toHaveValue("Packing list");
  await expect(page.locator(".bn-editor").getByText("Passport and charger")).toBeVisible();

  // The page menu is a sheet from the bottom; trashing the page returns home without it
  await page.getByRole("button", { name: "Page options" }).tap();
  await page.getByRole("button", { name: "Move to trash" }).tap();
  await expect(home).toBeVisible();
  await expect(page.getByRole("link", { name: "Packing list" })).toHaveCount(0);
});
