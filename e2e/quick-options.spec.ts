import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

async function assertNoAxeViolations(
  page: Page,
  label: string,
  scope?: string | Locator,
) {
  let builder = new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    // Brand Airbnb accent (#ff385c) on active SegmentedControl tabs is a pre-existing token outside this feature
    .exclude('[role="radio"][aria-checked="true"]');
  let markedEl: Locator | null = null;
  if (typeof scope === "string") {
    builder = builder.include(scope);
  } else if (scope) {
    markedEl = scope.first();
    await markedEl.evaluate((el) => el.setAttribute("data-axe-scope", "true"));
    builder = builder.include('[data-axe-scope="true"]');
  }
  try {
    const results = await builder.analyze();
    expect(
      results.violations,
      `${label} axe violations: ${JSON.stringify(results.violations.map((v) => v.id))}`,
    ).toEqual([]);
  } finally {
    if (markedEl) {
      await markedEl.evaluate((el) => el.removeAttribute("data-axe-scope"));
    }
  }
}

async function assertSheetFitsViewport(
  page: Page,
  {
    label,
    viewportHeight,
    maxHeightRatio,
    minTargetHeight,
    maxTargetHeight,
  }: {
    label: string;
    viewportHeight: number;
    maxHeightRatio: number;
    minTargetHeight: number;
    maxTargetHeight?: number;
  },
) {
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();

  const sheetBox = await sheet.boundingBox();
  expect(sheetBox, `${label}: sheet missing box`).not.toBeNull();
  expect(
    sheetBox!.height,
    `${label}: sheet height ${sheetBox!.height}px exceeds ${(maxHeightRatio * 100).toFixed(0)}dvh`,
  ).toBeLessThanOrEqual(viewportHeight * maxHeightRatio + 1);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${label}: horizontal overflow`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);

  const sheetFooter = sheet.getByTestId("sheet-footer");
  const footerBox = await sheetFooter.boundingBox();
  expect(footerBox, `${label}: footer missing box`).not.toBeNull();

  for (const name of ["1", "9", "0", "Backspace", "Add to cart"]) {
    const btn = sheet.getByRole("button", { name, exact: true });
    await expect(btn).toBeVisible();
    const box = await btn.boundingBox();
    expect(box, `${label}: button "${name}" missing box`).not.toBeNull();
    expect(
      box!.height,
      `${label}: "${name}" height ${box!.height}px below ${minTargetHeight}px`,
    ).toBeGreaterThanOrEqual(minTargetHeight - 0.5);
    if (maxTargetHeight !== undefined) {
      expect(
        box!.height,
        `${label}: "${name}" height ${box!.height}px above ${maxTargetHeight}px`,
      ).toBeLessThanOrEqual(maxTargetHeight + 0.5);
    }
    expect(box!.y, `${label}: "${name}" top clipped`).toBeGreaterThanOrEqual(0);
    expect(
      box!.y + box!.height,
      `${label}: "${name}" bottom clipped below ${viewportHeight}px`,
    ).toBeLessThanOrEqual(viewportHeight);
    if (name !== "Add to cart") {
      expect(
        box!.y + box!.height,
        `${label}: "${name}" occluded behind pinned footer`,
      ).toBeLessThanOrEqual(footerBox!.y + 1);
    }
  }
}

test("Quick options & Amount entry mode end-to-end (settings, override confirmation, 360x640 keypad, WhatsApp & repeat order)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const uniqueSuffix = String(Date.now()).slice(-7);
  const ownerPhone = `931${uniqueSuffix}`;
  const customerPhone = `932${uniqueSuffix}`;

  // 1. Isolated store signup
  await page.goto("/signup", { waitUntil: "networkidle" });
  await page.getByLabel("Owner name").fill("Quick Opt Owner");
  await page.getByLabel("Phone number").fill(ownerPhone);
  await page.getByLabel("4-digit PIN", { exact: true }).fill("2468");
  await page.getByLabel("Confirm 4-digit PIN").fill("2468");
  await page.getByRole("button", { name: /Next: Store details/i }).click();

  await page.getByLabel("Store name").fill("Quick Opt Poultry");
  await page.getByRole("button", { name: /Create store/i }).click();
  await page.getByRole("link", { name: /Skip for now/i }).click();
  await page.waitForURL(/\/sell/);

  // 2. Store quick defaults update (+ ₹150) & axe scan
  await page.goto("/store", { waitUntil: "networkidle" });
  await assertNoAxeViolations(
    page,
    "/store quick defaults",
    page.locator("section", {
      has: page.getByRole("heading", { name: "Default quick options" }),
    }),
  );
  await page.getByLabel("Add quick amount (₹)").fill("150");
  await page.getByRole("button", { name: "Add amount" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Store details saved.")).toBeVisible();

  // Verify no phantom interactive buttons exist in POS chip preview
  const storePreviewButtons = await page
    .getByRole("list", { name: /POS chip preview/i })
    .first()
    .locator("button")
    .count();
  expect(storePreviewButtons).toBe(0);

  // 3. Add category & Broiler product (₹220/kg)
  await page.goto("/products/categories", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Add category/i }).first().click();
  const catDialog = page.getByRole("dialog");
  await catDialog.getByLabel(/Category name/i).fill("Poultry");
  await catDialog.getByRole("button", { name: /Add category|Save/i }).click();
  await expect(catDialog).toBeHidden();

  await page.goto("/products/new", { waitUntil: "networkidle" });
  await page.getByLabel(/Product name/i).fill("Broiler Chicken");
  await page.getByLabel(/Price in rupees/i).fill("220");
  await page.getByRole("button", { name: /^Add product$/i }).click();
  await page.waitForURL(/\/products$/);

  // Test per-product override & Use store defaults clear confirmation (when customized)
  await page.getByRole("link", { name: /Broiler Chicken/i }).first().click();
  await page.waitForURL(/\/products\/.+/);
  await assertNoAxeViolations(
    page,
    "/products/[id] quick options",
    page.locator("section", {
      has: page.getByRole("heading", { name: "Quick options" }),
    }),
  );
  const useDefaultsSwitch = page.getByRole("switch", {
    name: /Use store defaults/i,
  });
  await useDefaultsSwitch.click();
  await expect(useDefaultsSwitch).toHaveAttribute("aria-checked", "false");
  // Add a custom amount ₹750 so clearing prompts confirmation
  await page.getByLabel("Add quick amount (₹)").fill("750");
  await page.getByRole("button", { name: "Add amount" }).click();
  await useDefaultsSwitch.click();
  const clearDialog = page.getByRole("dialog", {
    name: /Clear custom quick options/i,
  });
  await expect(clearDialog).toBeVisible();
  await clearDialog
    .getByRole("button", { name: /Clear & use store defaults/i })
    .click();
  await expect(useDefaultsSwitch).toHaveAttribute("aria-checked", "true");

  // Also test saving a custom per-product list and removing ₹150 for Broiler Chicken
  await useDefaultsSwitch.click();
  await page.getByRole("button", { name: "Remove ₹150" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Product saved.")).toBeVisible();

  // 4. Sell screen: create customer + open Broiler Chicken weight sheet at 360x640
  await page.goto("/sell", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Walk-in/i }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: /New customer/i }).click();
  await picker.getByLabel("Customer name").fill("Kottakkal Cafe");
  await picker.getByLabel(/Phone number/i).fill(customerPhone);
  await picker.getByRole("button", { name: /Save & select/i }).click();
  await expect(picker).toBeHidden();

  await page.getByRole("button", { name: /Broiler Chicken/i }).click();
  await assertSheetFitsViewport(page, {
    label: "Weight mode 360x640",
    viewportHeight: 640,
    maxHeightRatio: 0.96,
    minTargetHeight: 56,
    maxTargetHeight: 58,
  });
  await assertNoAxeViolations(page, "WeightEntrySheet Weight mode", '[role="dialog"]');

  // Switch to Amount (₹) mode -> whole rupees only, no decimal key, live ~909 g
  await page.getByRole("radio", { name: "Amount (₹)" }).click();
  await assertSheetFitsViewport(page, {
    label: "Amount mode 360x640",
    viewportHeight: 640,
    maxHeightRatio: 0.96,
    minTargetHeight: 56,
    maxTargetHeight: 58,
  });
  await assertNoAxeViolations(page, "WeightEntrySheet Amount mode", '[role="dialog"]');

  // At 360x800 (>= 700px tall), standard design.md 90dvh max-height and 64px keypad/CTA apply
  await page.setViewportSize({ width: 360, height: 800 });
  await assertSheetFitsViewport(page, {
    label: "Amount mode 360x800",
    viewportHeight: 800,
    maxHeightRatio: 0.9,
    minTargetHeight: 64,
  });
  await page.getByRole("radio", { name: "Weight" }).click();
  await assertSheetFitsViewport(page, {
    label: "Weight mode 360x800",
    viewportHeight: 800,
    maxHeightRatio: 0.9,
    minTargetHeight: 64,
  });
  await page.getByRole("radio", { name: "Amount (₹)" }).click();
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(
    page.getByRole("button", { name: "Decimal point" }),
  ).toHaveCount(0);

  // Per-product override removed ₹150 while keeping ₹200
  await expect(page.getByRole("button", { name: "₹150" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "₹200" })).toBeVisible();

  // Below ₹10 validation
  const weightSheet = page.getByRole("dialog");
  await weightSheet.getByRole("button", { name: "5", exact: true }).click();
  await expect(weightSheet.getByRole("status")).toContainText(/Minimum ₹10/i);
  await expect(weightSheet.getByRole("button", { name: "Add to cart" })).toBeDisabled();

  // Clear and enter ₹200 -> about 909 g
  await page.getByRole("button", { name: "Clear amount" }).click();
  await page.getByRole("button", { name: "₹200" }).click();
  await expect(page.getByTestId("derived-quantity-live")).toContainText(
    /about 909 g/i,
  );
  await expect(page.getByTestId("line-total")).toHaveText("₹200");
  await page.getByRole("button", { name: "Add to cart" }).click();

  // Re-open to verify Last: ₹200 chip restores Amount mode cleanly
  await page.getByRole("button", { name: /Broiler Chicken/i }).click();
  const lastChip = page.getByRole("button", { name: "Last: ₹200" });
  await expect(lastChip).toBeVisible();
  await page.getByRole("button", { name: /Close/i }).click();

  // 5. Complete sale and verify invoice + WhatsApp format
  await page.getByRole("button", { name: /Checkout/i }).click();
  const cartDialog = page.getByRole("dialog");
  await expect(cartDialog).toContainText("₹200 (about 909 g at ₹220/kg)");
  await cartDialog.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);

  await expect(page.getByTestId("canonical-invoice")).toContainText("~909 g");
  const waHref = await page.locator('a[href^="https://wa.me/"]').first().getAttribute("href");
  expect(decodeURIComponent(waHref || "")).toContain(
    "Broiler Chicken ₹200 (about 909 g at ₹220/kg)",
  );

  // 6. Repeat last order preserves amount mode
  await page.goto("/customers", { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /Kottakkal Cafe/i }).first().click();
  await page.waitForURL(/\/customers\/.+/);
  await page.getByRole("link", { name: /Repeat last order/i }).click();
  await page.waitForURL(/\/sell\?repeatSale=/);
  await expect(page.getByRole("button", { name: /Checkout/i })).toBeVisible();
  await page.getByRole("button", { name: /Checkout/i }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "₹200 (about 909 g at ₹220/kg)",
  );
});

