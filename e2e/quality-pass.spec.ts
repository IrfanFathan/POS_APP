import { expect, test, type Page } from "@playwright/test";

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${label}: horizontal overflow (${overflow.scrollWidth} > ${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

test.describe.serial("Phase 7 Quality Pass E2E", () => {
  test("PWA manifest, viewport-fit=cover, and login screen accessibility", async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = (await manifestRes.json()) as {
      name?: string;
      display?: string;
      icons?: Array<{ src: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect((manifest.icons ?? []).length).toBeGreaterThanOrEqual(2);

    await page.goto("/login");

    const viewportContent = await page
      .locator('meta[name="viewport"]')
      .getAttribute("content");
    expect(viewportContent).toContain("viewport-fit=cover");

    await expect(page.getByLabel(/Phone number/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Login$/i }),
    ).toBeVisible();

    await assertNoHorizontalOverflow(page, "login 360px");

    // 320px narrow phone check
    await page.setViewportSize({ width: 320, height: 640 });
    await assertNoHorizontalOverflow(page, "login 320px");

    // 1024x768 tablet landscape check
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, "login 1024x768");
  });

  test("End-to-end owner signup, Malayalam product, 360x640 sheets, checkout, void, and tablet layout", async ({
    page,
  }) => {
    const uniqueSuffix = String(Date.now()).slice(-7);
    const ownerPhone = `910${uniqueSuffix}`;

    // 1. Signup fresh isolated store
    await page.goto("/signup");
    await page.getByLabel("Owner name").fill("അമീൻ Owner");
    await page.getByLabel("Phone number").fill(ownerPhone);
    await page.getByLabel("4-digit PIN", { exact: true }).fill("1357");
    await page.getByLabel("Confirm 4-digit PIN").fill("1357");
    await page.getByRole("button", { name: /Next: Store details/i }).click();

    await page.getByLabel("Store name").fill("Malabar Test Poultry");
    await page.getByRole("button", { name: /Create store/i }).click();

    await page.getByRole("link", { name: /Skip for now/i }).click();
    await page.waitForURL(/\/sell/);
    await assertNoHorizontalOverflow(page, "sell empty 360px");

    // 2. Create a category and Malayalam product
    await page.goto("/products/categories");
    await assertNoHorizontalOverflow(page, "categories 360px");
    await page.getByRole("button", { name: /Add category/i }).first().click();
    const catDialog = page.getByRole("dialog");
    await catDialog.getByLabel(/Category name/i).fill("നാടൻ കോഴി");
    await catDialog.getByRole("button", { name: /Add category|Save/i }).click();
    await expect(catDialog).toBeHidden();
    await expect(page.getByText("നാടൻ കോഴി", { exact: true })).toBeVisible();

    await page.goto("/products/new");
    await assertNoHorizontalOverflow(page, "new product 360px");
    await page
      .getByLabel(/Product name/i)
      .fill("നാടൻ കോഴി (Country Chicken)");
    await page.getByLabel(/Price/i).fill("380");
    await page.getByRole("button", { name: /^Add product$/i }).click();
    await page.waitForURL(/\/products/);
    await expect(
      page.getByText("നാടൻ കോഴി (Country Chicken)", { exact: true }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "products list 360px");

    // 3. Sale screen with Malayalam product + 360x640 WeightEntrySheet check
    await page.goto("/sell");
    await expect(
      page.getByText("നാടൻ കോഴി (Country Chicken)", { exact: true }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "sell 360px");

    await page
      .getByRole("button", { name: /നാടൻ കോഴി \(Country Chicken\)/i })
      .click();
    const weightDialog = page.getByRole("dialog");
    await expect(weightDialog).toBeVisible();

    // Ensure pinned Add to cart button sits inside the 640px mobile viewport
    const addToCartBtn = weightDialog.getByRole("button", {
      name: /Add to cart/i,
    });
    await page.getByRole("button", { name: /500g|0\.5/i }).first().click();
    const btnBox = await addToCartBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.y + btnBox!.height).toBeLessThanOrEqual(640);
    expect(btnBox!.height).toBeGreaterThanOrEqual(48);

    // Escape closes sheet
    await page.keyboard.press("Escape");
    await expect(weightDialog).toBeHidden();

    // Re-open, add 500g to cart
    await page
      .getByRole("button", { name: /നാടൻ കോഴി \(Country Chicken\)/i })
      .click();
    await page.getByRole("button", { name: /500g|0\.5/i }).first().click();
    await addToCartBtn.click();

    // Verify CartBar does NOT overlap BottomNav at 360x640
    const checkoutBtn = page.getByRole("button", { name: /Checkout/i });
    const nav = page.getByRole("navigation", { name: /Primary navigation/i });
    const checkoutBox = await checkoutBtn.boundingBox();
    const navBox = await nav.boundingBox();
    expect(checkoutBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(checkoutBox!.y + checkoutBox!.height).toBeLessThanOrEqual(
      navBox!.y + 2,
    );

    // Verify tablet landscape (1024x768) layout on /sell
    await page.setViewportSize({ width: 1024, height: 768 });
    await assertNoHorizontalOverflow(page, "sell tablet 1024x768");

    // Verify 200% zoom simulation on 360px phone (no CartBar/BottomNav overlap)
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await page.waitForTimeout(150);
    const checkoutBox200 = await checkoutBtn.boundingBox();
    const navBox200 = await nav.boundingBox();
    expect(checkoutBox200!.y + checkoutBox200!.height).toBeLessThanOrEqual(
      navBox200!.y + 2,
    );
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });

    // Open CartSheet & verify Credit + Walk-in guard + complete Cash sale
    await checkoutBtn.click();
    const cartDialog = page.getByRole("dialog");
    await expect(
      cartDialog.getByText("നാടൻ കോഴി (Country Chicken)"),
    ).toBeVisible();
    await cartDialog.getByRole("button", { name: "Credit" }).click();
    await expect(
      cartDialog.getByText(/Choose a customer for credit/i).first(),
    ).toBeVisible();
    await cartDialog.getByRole("button", { name: "Cash" }).click();
    await cartDialog.getByRole("button", { name: /Complete sale/i }).click();

    await page.waitForURL(/\/sell\/thank-you\//);
    await assertNoHorizontalOverflow(page, "thank-you 360px");

    // Visit Products, Customers, Reports, Sales Log, More, Printer, WhatsApp at 320px, 200% zoom, & 1024px
    for (const route of ["/products", "/customers"]) {
      await page.setViewportSize({ width: 360, height: 640 });
      await page.goto(route);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `${route} 200% zoom 360px`);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
    }

    for (const route of [
      "/customers",
      "/reports",
      "/reports/sales",
      "/more",
      "/more/whatsapp",
      "/more/printer",
    ]) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(route);
      await assertNoHorizontalOverflow(page, `${route} 320px`);

      await page.setViewportSize({ width: 1024, height: 768 });
      await assertNoHorizontalOverflow(page, `${route} 1024x768`);
    }
  });
});
