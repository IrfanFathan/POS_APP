import { expect, test } from "@playwright/test";

test("F-02: sequential per-store bill numbers across checkout, void, sales log, and customer history", async ({
  page,
}) => {
  const uniqueSuffix = String(Date.now()).slice(-7);
  const ownerPhone = `917${uniqueSuffix}`;
  const customerPhone = `918${uniqueSuffix}`;

  // Create isolated store starting at counter 0
  await page.goto("/signup");
  await page.getByLabel("Owner name").fill("F02 Owner");
  await page.getByLabel("Phone number").fill(ownerPhone);
  await page.getByLabel("4-digit PIN", { exact: true }).fill("2468");
  await page.getByLabel("Confirm 4-digit PIN").fill("2468");
  await page.getByRole("button", { name: /Next: Store details/i }).click();

  await page.getByLabel("Store name").fill("Bill Sequence Shop");
  await page.getByRole("button", { name: /Create store/i }).click();
  await page.getByRole("link", { name: /Skip for now/i }).click();
  await page.waitForURL(/\/sell/);

  // Create category & product
  await page.goto("/products/categories");
  await page.getByRole("button", { name: /Add category/i }).first().click();
  const catDialog = page.getByRole("dialog");
  await catDialog.getByLabel(/Category name/i).fill("Poultry");
  await catDialog.getByRole("button", { name: /Add category|Save/i }).click();
  await expect(catDialog).toBeHidden();

  await page.goto("/products/new");
  await page.getByLabel(/Product name/i).fill("Broiler Bill Test");
  await page.getByLabel(/Price in rupees/i).fill("220");
  await page.getByRole("button", { name: /^Add product$/i }).click();
  await page.waitForURL(/\/products$/);

  // Sale 1 (credit sale with customer) -> B-000001
  await page.goto("/sell");
  await page.getByRole("button", { name: /Walk-in/i }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: /New customer/i }).click();
  await picker.getByLabel("Customer name").fill("Bill Customer");
  await picker.getByLabel(/Phone number/i).fill(customerPhone);
  await picker.getByRole("button", { name: /Save & select/i }).click();
  await expect(picker).toBeHidden();

  await page.getByRole("button", { name: /Broiler Bill Test/i }).click();
  await page.getByRole("button", { name: "500g" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  const cartDialog = page.getByRole("dialog");
  await cartDialog.getByRole("button", { name: "Credit" }).click();
  await cartDialog.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);
  await expect(page.getByText(/Bill B-000001/)).toBeVisible();

  // Sale 2 (walk-in cash) -> B-000002
  await page.getByRole("link", { name: /New Sale/i }).click();
  await page.waitForURL(/\/sell$/);
  await page.getByRole("button", { name: /Broiler Bill Test/i }).click();
  await page.getByRole("button", { name: "1 kg" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  await page.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);
  await expect(page.getByText(/Bill B-000002/)).toBeVisible();

  // Verify Sales Log shows B-000001 & B-000002, then void B-000001
  await page.goto("/reports/sales");
  await expect(page.getByText("B-000001")).toBeVisible();
  await expect(page.getByText("B-000002")).toBeVisible();
  await page.getByRole("link", { name: /Bill Customer/i }).first().click();
  await page.waitForURL(/\/reports\/sales\//);
  await expect(page.getByRole("heading", { name: /Bill B-000001/ })).toBeVisible();

  await page.getByRole("button", { name: /Void sale/i }).click();
  const voidDialog = page.getByRole("dialog", { name: /Void bill B-000001/i });
  await voidDialog.getByRole("button", { name: "Wrong weight" }).click();
  await voidDialog.getByRole("button", { name: /Confirm void sale/i }).click();
  await expect(page.getByText(/This bill is voided/i)).toBeVisible();

  // Sale 3 must be B-000003 (never reusing B-000001)
  await page.goto("/sell");
  await page.getByRole("button", { name: /Broiler Bill Test/i }).click();
  await page.getByRole("button", { name: "250g" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  await page.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);
  await expect(page.getByText(/Bill B-000003/)).toBeVisible();

  // Verify Customer Detail shows Bill B-000001 on both the original credit debit and void reversal
  await page.goto("/customers");
  await page.getByRole("link", { name: /Bill Customer/i }).first().click();
  await page.waitForURL(/\/customers\//);
  await expect(page.getByText(/Bill B-000001 • Sale/i)).toBeVisible();
  await expect(page.getByText(/Bill B-000001 • Void reversal/i)).toBeVisible();
});

