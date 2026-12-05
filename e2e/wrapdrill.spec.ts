import { expect, test } from "@playwright/test";

async function countValue(page: import("@playwright/test").Page, verdict: string) {
  return page.locator(`[data-testid="count-${verdict}"] strong`).innerText();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "WrapDrill" })).toBeVisible();
  await expect(page.locator('[data-testid="count-none"] strong')).toHaveText(/\d/);
});

test("flipping the outage switch changes counts and the evidence drawer opens", async ({ page }) => {
  await expect(page.locator('[data-testid="count-none"] strong')).toHaveText("1");
  await expect(page.locator('[data-testid="count-unknown"] strong')).toHaveText("1");
  await expect(page.locator('[data-testid="count-alternative"] strong')).toHaveText("2");
  await expect(page.locator('[data-testid="count-unaffected"] strong')).toHaveText("1");

  await page.locator(".switch-row").click();
  await expect(page.locator('[data-testid="count-none"] strong')).toHaveText("0");
  await expect(page.locator('[data-testid="count-unaffected"] strong')).toHaveText("4");
  expect(await countValue(page, "none")).not.toBe("1");

  await page.locator(".switch-row").click();
  await expect(page.locator('[data-testid="count-none"] strong')).toHaveText("1");

  await page.locator(".exposure-row.none").first().click();
  await expect(page.getByRole("dialog", { name: "Exposure evidence" })).toBeVisible();
  await expect(page.getByText("Fetch time")).toBeVisible();
  await expect(page.getByText("/v3/cryptocurrency/quotes/latest").first()).toBeVisible();
  await expect(page.getByText("API refusals")).toBeVisible();
});

test("chain profiles produce different alternative counts", async ({ page }) => {
  await page.getByRole("button", { name: "Chain" }).click();
  await page.getByLabel("Remove chain").selectOption("arbitrum");
  await expect(page.locator('[data-testid="count-alternative"] strong')).toHaveText("2");

  await page.getByRole("button", { name: "Ethereum only" }).click();
  await expect(page.locator('[data-testid="count-alternative"] strong')).toHaveText("1");
});
