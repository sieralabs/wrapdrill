import { expect, test, type Locator } from "@playwright/test";

test.skip(!process.env.CMC_API_KEY, "Live WrapDrill e2e requires CMC_API_KEY.");

async function countValue(page: import("@playwright/test").Page, verdict: string) {
  return Number(await page.locator(`[data-testid="count-${verdict}"] strong`).innerText());
}

async function waitForDrillResponse(page: import("@playwright/test").Page, action: () => Promise<unknown>) {
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => candidate.url().includes("/api/drill") && candidate.request().method() === "POST", {
      timeout: 20_000,
    }),
    action(),
  ]);
  expect(response.ok()).toBe(true);
  return response;
}

async function chooseWrapperByIssuer(page: import("@playwright/test").Page, select: Locator, issuerName: string) {
  const selectedLabel = await select.evaluate((element) => {
    const input = element as HTMLSelectElement;
    return input.selectedOptions[0]?.textContent ?? "";
  });
  if (selectedLabel.includes(issuerName)) return;

  const value = await select.locator("option").evaluateAll(
    (options, issuer) => options.find((option) => option.textContent?.includes(issuer))?.getAttribute("value") ?? null,
    issuerName,
  );
  expect(value, `${issuerName} wrapper option should exist`).not.toBeNull();
  await waitForDrillResponse(page, () => select.selectOption(value));
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "WrapDrill" })).toBeVisible();
  await expect(page.locator(".live-pill")).toHaveText("Live CMC data", { timeout: 20_000 });
  await expect(page.locator('[data-testid="count-unaffected"] strong')).toHaveText(/\d/, { timeout: 20_000 });
});

test("live issuer outage finds same-underlying different-issuer alternatives and opens evidence", async ({ page }) => {
  for (const index of [0, 1, 2]) {
    await chooseWrapperByIssuer(page, page.locator('.asset-card.selected select[id^="wrapper-"]').nth(index), "Backed Assets");
  }
  const issuerOutage = page.getByLabel("Remove issuer");
  const selectedIssuer = await issuerOutage.evaluate((element) => {
    const input = element as HTMLSelectElement;
    return input.selectedOptions[0]?.textContent ?? "";
  });
  if (selectedIssuer !== "Backed Assets") {
    await waitForDrillResponse(page, () => issuerOutage.selectOption({ label: "Backed Assets" }));
  }

  await expect(page.locator(".exposure-row.alternative").first()).toBeVisible({ timeout: 20_000 });
  expect(await countValue(page, "alternative")).toBeGreaterThan(0);

  await page.locator(".exposure-row.alternative").first().click();
  const dialog = page.getByRole("dialog", { name: "Exposure evidence" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Alternative wrapper")).toBeVisible();
  await expect(dialog.getByText("Fetch time")).toBeVisible();
  await expect(dialog.getByText("/v5/real-world-assets/quotes/latest").first()).toBeVisible();
  await expect(dialog.getByText("/v2/cryptocurrency/info").first()).toBeVisible();
  await expect(dialog.getByText("No refusals returned for this drill.")).toBeVisible();
});

test("turning the outage switch off restores live exposures to the unaffected baseline", async ({ page }) => {
  const exposureCount = await page.locator(".exposure-row").count();
  expect(exposureCount).toBeGreaterThanOrEqual(3);

  await waitForDrillResponse(page, () => page.locator(".switch-row").click());
  await expect(page.locator('[data-testid="count-unaffected"] strong')).toHaveText(String(exposureCount), { timeout: 20_000 });
  expect(await countValue(page, "alternative")).toBe(0);
  expect(await countValue(page, "none")).toBe(0);
  expect(await countValue(page, "unknown")).toBe(0);
});

test("the Ethereum-only profile never broadens the live alternative set", async ({ page }) => {
  await expect(page.locator(".exposure-row").first()).toBeVisible({ timeout: 20_000 });
  const broadAlternatives = await countValue(page, "alternative");

  const response = await waitForDrillResponse(page, () => page.getByRole("button", { name: "Ethereum only" }).click());
  const drill = await response.json();
  await expect(page.locator('[data-testid="count-alternative"] strong')).toHaveText(String(drill.after.alternative), { timeout: 20_000 });
  const ethereumAlternatives = await countValue(page, "alternative");

  expect(ethereumAlternatives).toBeLessThanOrEqual(broadAlternatives);
});
