import { expect, test } from "@playwright/test";

test("F-01: Customer Detail loads with sales, ledger history, payment, and repeat order", async ({
  page,
}) => {
  const uniqueSuffix = String(Date.now()).slice(-7);
  const ownerPhone = `915${uniqueSuffix}`;
  const customerPhone = `916${uniqueSuffix}`;

  // Create an isolated store so test stays independent of seed state
  await page.goto("/signup");
  await page.getByLabel("Owner name").fill("Audit Owner");
  await page.getByLabel("Phone number").fill(ownerPhone);
  await page.getByLabel("4-digit PIN", { exact: true }).fill("2468");
  await page.getByLabel("Confirm 4-digit PIN").fill("2468");
  await page.getByRole("button", { name: /Next: Store details/i }).click();

  await page.getByLabel("Store name").fill("Audit F01 Shop");
  await page.getByRole("button", { name: /Create store/i }).click();
  await page.getByRole("link", { name: /Skip for now/i }).click();
  await page.waitForURL(/\/sell/);

  // Create a category and product so a credit sale + ledger entry can be recorded
  await page.goto("/products/categories");
  await page.getByRole("button", { name: /Add category/i }).first().click();
  const catDialog = page.getByRole("dialog");
  await catDialog.getByLabel(/Category name/i).fill("ChickenCat");
  await catDialog.getByRole("button", { name: /Add category|Save/i }).click();
  await expect(catDialog).toBeHidden();
  await expect(page.getByText("ChickenCat", { exact: true })).toBeVisible();

  await page.goto("/products/new");
  await page.getByLabel(/Product name/i).fill("Broiler F01");
  await page.getByLabel(/Price in rupees/i).fill("220");
  await page.getByRole("button", { name: /^Add product$/i }).click();
  await page.waitForURL(/\/products$/);
  await expect(page.getByText("Broiler F01", { exact: true })).toBeVisible();

  // Complete a credit sale with a new customer (inserts sales + ledger_entries)
  await page.goto("/sell");
  await page.getByRole("button", { name: /Walk-in/i }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: /New customer/i }).click();
  await picker.getByLabel("Customer name").fill("Customer F01 Hotel");
  await picker.getByLabel(/Phone number/i).fill(customerPhone);
  await picker.getByRole("button", { name: /Save & select/i }).click();
  await expect(picker).toBeHidden();

  await page.getByRole("button", { name: /^Broiler F01/i }).click();
  await page.getByRole("button", { name: "1 kg" }).click();
  await page.getByRole("button", { name: /Add to cart/i }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  const cartDialog = page.getByRole("dialog");
  await cartDialog.getByRole("button", { name: "Credit" }).click();
  await cartDialog.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);

  // Open Customers list -> Customer Detail
  await page.goto("/customers");
  await page.getByRole("link", { name: /Customer F01 Hotel/i }).click();
  await page.waitForURL(/\/customers\//);

  await expect(page.getByText(/Could not load customer account/i)).toHaveCount(0);
  await expect(page.getByTestId("customer-balance-amount")).toHaveText("₹220");
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(
    page.getByText(/Sale ₹220, paid ₹0, due ₹220/i),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Record payment" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Repeat last order" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remind on WhatsApp" }),
  ).toBeEnabled();

  // Record half payment and confirm ledger + balance update
  await page.getByRole("button", { name: "Record payment" }).click();
  const paySheet = page.getByRole("dialog", { name: "Record payment" });
  await paySheet.getByRole("button", { name: /Half/i }).click();
  await paySheet.getByRole("button", { name: /Save payment/i }).click();
  await expect(paySheet).toBeHidden();
  await expect(page.getByTestId("customer-balance-amount")).toHaveText("₹110");
  await expect(page.getByText(/Payment received ₹110/i)).toBeVisible();

  // Repeat last order loads items back onto /sell
  await page.getByRole("link", { name: "Repeat last order" }).click();
  await page.waitForURL(/\/sell\?repeatSale=/);
  await expect(page.getByRole("button", { name: /Checkout/i })).toBeVisible();
});

