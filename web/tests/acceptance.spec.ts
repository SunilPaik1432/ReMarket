import { test, expect, Page } from "@playwright/test";
import path from "node:path";
const stamp = Date.now();
const password = "Acceptance-test!52";
const title = "Birch desk " + stamp;
const email = (role: string) => role + stamp + "@example.com";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const link = (p: Page, name: string) =>
  p.getByRole("link", { name, exact: true });
async function credentials(p: Page, role: string, pass = password) {
  await p.getByLabel("Email").fill(email(role));
  await p.getByLabel("Password").fill(pass);
}
async function register(p: Page, role: string) {
  await p.goto("/#register");
  await p.getByLabel("Full name").fill("Audit " + role);
  await credentials(p, role);
  await button(p, "Register").click();
  await expect(p.getByText("Fresh finds")).toBeVisible();
}
async function sell(p: Page, name: string) {
  await link(p, "Sell").click();
  await p.getByLabel("Title").fill(name);
  await p
    .getByLabel("Description")
    .fill("Solid wood <script>window.auditMarker=true</script>");
  await p.getByLabel("Category").selectOption({ label: "Furniture" });
  await p.getByLabel("Condition").selectOption({ label: "Good" });
  await p.getByLabel("City").fill("Kochi");
  await p.getByLabel("Price").fill("4250");
  await p
    .locator("input[type=file]")
    .setInputFiles(
      ["2", "24"].map((i) => path.resolve("../api/photos/" + i + ".jpg")),
    );
  await expect(p.getByAltText("Preview")).toHaveCount(2);
  await button(p, "Publish listing").click();
  await expect(p.getByRole("heading", { name })).toBeVisible();
  return p.url();
}
test("registration, persisted login, error messages, logout and expired session", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 812 });
  await register(p, "new");
  await expect(p.getByText("Signed in", { exact: true })).toBeVisible();
  const feedback = await p.locator(".toast").boundingBox();
  const header = await p.locator("header").boundingBox();
  expect(feedback!.y).toBeGreaterThan(header!.height);
  await p.reload();
  await link(p, "Profile").click();
  await expect(p.getByText(email("new"))).toBeVisible();
  await button(p, "Sign out").click();
  await link(p, "Sign in").click();
  await p.getByText("Create an account →").click();
  await p.getByLabel("Full name").fill("Duplicate");
  await credentials(p, "new");
  await button(p, "Register").click();
  await expect(p.getByText(/Entry already exists/)).toBeVisible();
  await p.goto("/#login");
  await credentials(p, "new", "Incorrect-123");
  await button(p, "Sign in").click();
  await expect(p.getByText("Check your email and password")).toBeVisible();
  await credentials(p, "new");
  await button(p, "Sign in").click();
  await expect(p.getByText("Fresh finds")).toBeVisible();
  await p.context().clearCookies();
  await link(p, "Offers").click();
  await expect(p.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(p.getByText(/Session expired/)).toBeVisible();
});
test("multi-image gallery, search within filters, owner deletion and direct link", async ({
  page: p,
}) => {
  await register(p, "owner");
  const url = await sell(p, title);
  const main = p.locator(".large img");
  await expect(p.getByText(/Solid wood <script>/)).toBeVisible();
  expect(await p.evaluate(() => Reflect.has(window, "auditMarker"))).toBe(
    false,
  );
  const first = await main.getAttribute("src");
  await button(p, "Photo 2").click();
  await expect(main).not.toHaveAttribute("src", first!);
  await expect
    .poll(() => main.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  await button(p, "Photo 1").click();
  await expect(main).toHaveAttribute("src", first!);
  await p.getByText("← Browse listings").click();
  await button(p, "Furniture").click();
  await button(p, "Filters").click();
  await p.getByLabel("City").fill("Kochi");
  await p.getByLabel("Min ₹").fill("4250");
  await p.getByLabel("Max ₹").fill("4250");
  await button(p, "Apply").click();
  await expect(p).toHaveURL(/high=4250/);
  await p.getByLabel("Search listings").fill(title);
  await expect(p.locator("article").filter({ hasText: title })).toBeVisible();
  await expect(p.getByLabel("Search listings")).toHaveValue(title);
  await p.getByLabel("Search listings").press("Enter");
  await expect(p).toHaveURL(/q=Birch/);
  // Hash navigation precedes React replacing the previous filter form.
  await expect(
    p.getByRole("heading", { name: "Results for “" + title + "”" }),
  ).toBeVisible();
  await expect(p.getByLabel("City")).toHaveValue("Kochi");
  await expect(p.getByLabel("Max ₹")).toHaveValue("4250");
  await expect(p.locator("article")).toHaveCount(1);
  await link(p, "Clear").click();
  await expect(p).toHaveURL(/#browse$/);
  await expect(
    p.getByRole("heading", { name: "Browse listings" }),
  ).toBeVisible();
  await expect(p.locator("article")).toHaveCount(12);
  await p.goto(url);
  p.once("dialog", (d) => d.dismiss());
  await button(p, "Delete listing").click();
  await expect(p.getByText(title)).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await button(p, "Delete listing").click();
  await expect(p.getByText("Listing deleted")).toBeVisible();
  await expect(p.getByText(/No items here yet/)).toBeVisible();
  await p.goto(url);
  await expect(p.getByText("Resource unavailable or private")).toBeVisible();
});
test("live socket reconnect replays only missed messages and rejects unrelated UI access", async ({
  page: s,
  browser,
}) => {
  await register(s, "host");
  const url = await sell(s, title + " conversation");
  const b = await browser.newPage(),
    other = await browser.newPage();
  await register(b, "guest");
  await b.goto(url);
  await button(b, "Message seller").click();
  await expect(b.getByText(/· Live/)).toBeVisible();
  const thread = b.url();
  await link(s, "Inbox").click();
  await s.locator("aside a").first().click();
  await expect(s.getByText(/· Live/)).toBeVisible();
  async function send(p: Page, text: string) {
    await p.getByLabel("Message", { exact: true }).fill(text);
    await button(p, "Send").click();
    await expect(p.getByRole("log")).toContainText(text);
  }
  await send(b, "First private message");
  await expect(s.getByRole("log")).toContainText("First private message");
  await b.context().setOffline(true);
  await expect(b.getByText(/Reconnecting/)).toBeVisible();
  await send(s, "While offline");
  await expect(b.getByRole("log")).not.toContainText("While offline");
  await b.context().setOffline(false);
  await expect(b.getByText(/· Live/)).toBeVisible();
  await expect(b.getByRole("log")).toContainText("While offline");
  await expect(b.locator("[role=log] time")).toHaveCount(2);
  await expect(b.locator("aside a")).toContainText("While offline");
  await register(other, "outsider");
  await other.goto(thread);
  await expect(other.getByText(/Message a seller to start/)).toBeVisible();
  await expect(other.getByRole("log")).toHaveCount(0);
  await other.goto(url.replace("#item/", "#edit/"));
  await expect(
    other.getByText("Only the seller can edit an available item."),
  ).toBeVisible();
  await other.goto("/#reports");
  await expect(other.getByText("Page unavailable")).toBeVisible();
  await other.close();
  await b.close();
});

test("seller rejection, revised offer, sale and consistent status", async ({
  page: s,
  browser,
}) => {
  const name = title + " repeated";
  await register(s, "trade");
  const url = await sell(s, name);
  const b = await browser.newPage();
  await register(b, "bidder");
  await b.goto(url);
  await button(b, "Save to favourites").click();
  await expect(button(b, "Remove from favourites")).toBeVisible();
  await b.getByLabel("Offer amount").fill("-1");
  await button(b, "Make offer").click();
  await expect(b.locator('input[name="amount"]:invalid')).toHaveCount(1);
  await b.getByLabel("Offer amount").fill("3000");
  let submissions = 0;
  b.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/offers")) submissions++;
  });
  await button(b, "Make offer").dblclick();
  await expect(b.getByText("PENDING", { exact: true })).toBeVisible();
  expect(submissions).toBe(1);
  await link(s, "Review offers").click();
  s.on("dialog", (d) => d.accept());
  await button(s, "Reject").click();
  await expect(s.getByText("REJECTED", { exact: true })).toBeVisible();
  await b.reload();
  await expect(b.getByText("REJECTED", { exact: true })).toBeVisible();
  await link(b, name).click();
  await b.getByLabel("Offer amount").fill("3900");
  await button(b, "Make offer").click();
  await expect(b.getByText("PENDING", { exact: true })).toBeVisible();
  await s.reload();
  await button(s, "Accept").click();
  await expect(s.getByText("ACCEPTED", { exact: true })).toBeVisible();
  await b.reload();
  await expect(b.getByText("ACCEPTED", { exact: true })).toBeVisible();
  await s.goto(url);
  await expect(button(s, "Delete listing")).toHaveCount(0);
  await button(s, "Mark sold").click();
  await expect(s.getByText("SOLD", { exact: true })).toBeVisible();
  await b.goto(url);
  await expect(b.getByText("SOLD", { exact: true })).toBeVisible();
  await expect(button(b, "Make offer")).toHaveCount(0);
  for (const [p, hash] of [
    [b, "saved"],
    [b, "browse?q=" + encodeURIComponent(name)],
    [s, "mine"],
  ] as const) {
    await p.goto("/#" + hash);
    await expect(
      p
        .locator("article")
        .filter({ hasText: name })
        .getByText("SOLD", { exact: true }),
    ).toBeVisible();
  }
  for (const [p, hash] of [
    [s, "seller"],
    [b, "offers"],
  ] as const) {
    await p.goto("/#" + hash);
    await expect(
      p
        .locator("section")
        .filter({ hasText: "ACCEPTED" })
        .getByText("SOLD", { exact: true }),
    ).toBeVisible();
  }
  await b.close();
});
