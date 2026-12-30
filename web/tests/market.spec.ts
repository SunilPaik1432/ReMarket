import { test, expect, Page } from "@playwright/test";
import path from "node:path";

async function login(page: Page, name: string) {
  await page.goto("/#login");
  await page.getByLabel("Email").fill(name + "@remarket.example.com");
  await page.getByLabel("Password").fill("DemoMarket!42");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();
  await expect(page.getByText("Fresh finds", { exact: true })).toBeVisible();
}
const title = "Travel camera " + Date.now();
async function publish(page: Page, name: string) {
  await page.getByRole("link", { name: "Sell", exact: true }).click();
  await page.getByLabel("Title").fill(name);
  await page.getByLabel("Description").fill("Working camera with lens");
  await page.getByLabel("Price").fill("9500");
  await page.getByLabel("City").fill("Kochi");
  await page
    .locator("input[type=file]")
    .setInputFiles(path.resolve("../api/photos/1.jpg"));
  await expect(page.getByAltText("Preview")).toBeVisible();
  await page.getByText("Publish listing").click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return page.url();
}

test("seller publishes, edits and records a direct sale", async ({ page }) => {
  await login(page, "seller2");
  await publish(page, title + " direct");
  await page.getByRole("link", { name: "Edit listing" }).click();
  await page.getByLabel("Price").fill("8100");
  await page.getByText("Save changes").click();
  await expect(page.getByText("₹8,100")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Mark sold").click();
  await expect(page.getByText("SOLD", { exact: true })).toBeVisible();
});

test("buyer searches, filters and toggles a favourite", async ({ page }) => {
  await login(page, "buyer2");
  await page.getByLabel("Search listings").fill("DSLR");
  await page.getByLabel("Search listings").press("Enter");
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("City").fill("Bengaluru");
  await page.getByLabel("Max ₹").fill("30000");
  await page.getByText("Apply", { exact: true }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Save to favourites" }).click();
  await expect(
    page.getByText("Saved to favourites", { exact: true }),
  ).toBeVisible();
  await page.getByText("Saved", { exact: true }).click();
  await page
    .locator("article")
    .filter({ hasText: "DSLR" })
    .getByRole("button")
    .click();
  await expect(page.getByText("DSLR camera kit")).toHaveCount(0);
});

test("offer acceptance reserves and prevents bidding", async ({
  page,
  browser,
}) => {
  await login(page, "seller");
  const url = await publish(page, title + " offer");
  const buyer = await browser.newPage();
  await login(buyer, "buyer");
  await buyer.goto(url);
  await buyer.getByLabel("Offer amount").fill("8000");
  await buyer.getByText("Make offer").click();
  await expect(buyer.getByText(title + " offer")).toBeVisible();
  await expect(buyer.getByRole("heading", { name: "My offers" })).toBeVisible();
  await expect(
    buyer
      .locator("section")
      .filter({ hasText: title + " offer" })
      .getByText("PENDING", { exact: true }),
  ).toBeVisible();
  await page.getByText("Review offers").click();
  page.on("dialog", (d) => d.accept());
  await page
    .locator("section")
    .filter({ hasText: title + " offer" })
    .getByText("Accept", { exact: true })
    .click();
  await expect(
    page
      .locator("section")
      .filter({ hasText: title + " offer" })
      .getByText("ACCEPTED"),
  ).toBeVisible();
  await buyer.goto(url);
  await expect(buyer.getByText("RESERVED", { exact: true })).toBeVisible();
  await expect(buyer.getByText("Make offer")).toHaveCount(0);
  await buyer.close();
});

test("live messaging and history recovery", async ({ page, browser }) => {
  await login(page, "seller");
  const url = await publish(page, title + " chat");
  const buyer = await browser.newPage();
  await login(buyer, "buyer");
  await buyer.goto(url);
  await buyer.getByText("Message seller").click();
  await expect(buyer.getByText(/· Live/)).toBeVisible();
  await page.getByText("Inbox", { exact: true }).click();
  await page
    .locator("aside")
    .getByText(new RegExp(title + " chat"))
    .click();
  await expect(page.getByText(/· Live/)).toBeVisible();
  await buyer
    .getByLabel("Message", { exact: true })
    .fill("Pickup this evening?");
  await buyer.getByText("Send", { exact: true }).click();
  await expect(page.getByRole("log")).toContainText("Pickup this evening?");
  await page.getByLabel("Message", { exact: true }).fill("Yes at six");
  await page.getByText("Send", { exact: true }).click();
  await expect(buyer.getByRole("log")).toContainText("Yes at six");
  await buyer.reload();
  await expect(buyer.locator("[role=log] time")).toHaveCount(2);
  await buyer.close();
});

test("buyer reports and administrator hides", async ({ page, browser }) => {
  await login(page, "seller");
  const url = await publish(page, title + " moderation");
  const b = await browser.newPage();
  await login(b, "buyer");
  await b.goto(url);
  await b.getByText("Report listing").click();
  await b.getByLabel("Reason").fill("Inconsistent listing details");
  await b.getByText("Submit report").click();
  await expect(b.getByText("Report submitted")).toBeVisible();
  const admin = await browser.newPage();
  await admin.goto("/admin/login");
  await admin.getByLabel("Admin email").fill("admin@remarket.example.com");
  await admin.getByLabel("Password").fill("DemoMarket!42");
  await admin.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(
    admin.getByRole("heading", { name: /Moderate reports/ }),
  ).toBeVisible();
  admin.on("dialog", (d) => d.accept());
  await admin
    .locator("section")
    .filter({ hasText: title + " moderation" })
    .getByText("Hide listing")
    .click();
  await expect(
    admin.getByText("Listing hidden", { exact: true }),
  ).toBeVisible();
  await b.reload();
  await expect(b.getByText("Resource unavailable or private")).toBeVisible();
  await admin.close();
  await b.close();
});

test("mobile navigation, catalog and details fit", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(12);
  await expect(page.getByRole("link", { name: "Inbox" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.locator("article a").first().click();
  await expect(page.getByText("Sign in to contact seller")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
