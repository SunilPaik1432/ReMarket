import { test, expect, Page } from "@playwright/test";
import path from "node:path";

async function login(page: Page, role: string) {
  await page.goto("/#login");
  await page.getByLabel("Email").fill(role + "@remarket.example.com");
  await page.getByLabel("Password").fill("DemoMarket!42");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();
  await expect(page.getByText("Fresh finds", { exact: true })).toBeVisible();
}

test("draft saving, publish from mine, profile edit and buyer hub", async ({
  page,
}) => {
  const title = "Draft Keyboard " + Date.now();
  await login(page, "seller3");
  await page.getByRole("link", { name: "Sell", exact: true }).click();
  await page.getByLabel("Title").fill(title);
  await page
    .getByLabel("Description")
    .fill("Mechanical keyboard with tactile switches");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("Price").fill("2800");
  await page
    .locator("input[type=file]")
    .setInputFiles(path.resolve("../api/photos/1.jpg"));
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await expect(page.getByText(title)).toBeVisible();
  await page
    .locator(".card-wrap")
    .filter({ hasText: title })
    .getByRole("button", { name: "Publish" })
    .click();
  await expect(page.getByText("Listing published")).toBeVisible();
  await page
    .locator(".card-wrap")
    .filter({ hasText: title })
    .getByRole("button", { name: "Deactivate" })
    .click();
  await expect(page.getByText("Listing deactivated")).toBeVisible();

  await page.getByRole("link", { name: "Profile" }).click();
  await page.getByLabel("Bio").fill("Verified electronics collector");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile updated")).toBeVisible();
  await page.getByRole("link", { name: /View public seller profile/ }).click();
  await expect(page.getByText("PUBLIC SELLER PROFILE")).toBeVisible();
  await expect(page.getByText("Verified electronics collector")).toBeVisible();
  await page.goto("/#buyer");
  await expect(
    page.getByRole("heading", { name: "Buyer dashboard" }),
  ).toBeVisible();
});

test("counteroffer, history and withdrawal", async ({ page, browser }) => {
  await login(page, "seller5");
  const title = "Counter Lamp " + Date.now();
  await page.getByRole("link", { name: "Sell", exact: true }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill("Brass desk lamp");
  await page.getByLabel("City").fill("Delhi");
  await page.getByLabel("Price").fill("3000");
  await page
    .locator("input[type=file]")
    .setInputFiles(path.resolve("../api/photos/11.jpg"));
  await page.getByRole("button", { name: "Publish listing" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const url = page.url();

  const buyer = await browser.newPage();
  await login(buyer, "buyer2");
  await buyer.goto(url);
  await buyer.getByLabel("Offer amount").fill("2200");
  await buyer.getByRole("button", { name: "Make offer" }).click();
  await expect(buyer.getByRole("heading", { name: "My offers" })).toBeVisible();
  await expect(buyer).toHaveURL(/#offers$/);
  const bcard = buyer.locator("section").filter({ hasText: title });
  await expect(bcard.getByText("PENDING", { exact: true })).toBeVisible();

  await page.goto("/#seller");
  const card = page.locator("section").filter({ hasText: title });
  await card.getByRole("button", { name: "Counter" }).click();
  await card.getByLabel("Counter amount (₹)").fill("2600");
  await card.getByRole("button", { name: "Send counter" }).click();
  await expect(page.getByText("Counteroffer sent")).toBeVisible();
  await expect(card.getByText("COUNTERED", { exact: true })).toBeVisible();

  await buyer.reload();
  await expect(bcard.getByText("COUNTERED", { exact: true })).toBeVisible();
  await bcard.getByRole("button", { name: "History" }).click();
  await expect(bcard.getByText("NEGOTIATION HISTORY")).toBeVisible();
  buyer.once("dialog", (d) => d.accept());
  await bcard.getByRole("button", { name: "Withdraw" }).click();
  await expect(buyer.getByText("Offer withdrawn")).toBeVisible();
  await buyer.close();
});

test("product details zoom, safety tips, comparison and admin console", async ({
  page,
}) => {
  await page.goto("/#item/64");
  await expect(page.getByText("SPECIFICATIONS")).toBeVisible();
  await expect(
    page.getByText("Illustrative listing. Details and photographs are not actual seller submissions."),
  ).toBeVisible();
  await expect(page.getByText(/AI-generated photos|Demo listing/)).toHaveCount(0);
  await expect(page.getByText("HANDOVER & SAFE MEETUP GUIDE")).toBeVisible();
  await page.getByRole("button", { name: "Zoom photo" }).click();
  await expect(page.getByRole("dialog", { name: "Photo zoom" })).toBeVisible();
  await page.getByRole("button", { name: "Close zoom" }).click();

  await page.goto("/#browse");
  await expect(page.locator("article").first()).toBeVisible();
  await expect(page.locator("article").getByText(/Demo · AI photos/)).toHaveCount(0);
  const compareBtns = page.locator(".compare-btn");
  await compareBtns.nth(0).click();
  await compareBtns.nth(1).click();
  await page.getByRole("button", { name: "Compare now" }).click();
  await expect(
    page.getByRole("dialog", { name: "Compare products" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close comparison" }).click();

  // Normal user cannot access /admin or sign in at /admin/login
  await login(page, "buyer");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel("Admin email").fill("buyer@remarket.example.com");
  await page.getByLabel("Password").fill("DemoMarket!42");
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page.getByText("Administrator required")).toBeVisible();

  // Admin signs in at /admin/login while buyer remains signed in on marketplace
  await page.getByLabel("Admin email").fill("admin@remarket.example.com");
  await page.getByLabel("Password").fill("DemoMarket!42");
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.getByText("Listings by category")).toBeVisible();
  await page.getByRole("button", { name: "Users" }).click();
  await expect(page.getByText("admin@remarket.example.com")).toBeVisible();

  // Marketplace buyer session is still active in the same browser
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByText("buyer@remarket.example.com")).toBeVisible();

  // Admin logout ends only admin session, preserving buyer marketplace session
  await page.goto("/admin");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();

  await page.goto("/#forgot-password");
  await page.getByLabel("Email").fill("buyer@remarket.example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account exists/)).toBeVisible();
});
