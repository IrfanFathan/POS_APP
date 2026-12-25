import { expect, test } from "@playwright/test";

test("Open orders butchering workflow: token creation, queue, final weight, cancellation, payment, and reports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const uniqueSuffix = String(Date.now()).slice(-7);
  const ownerPhone = `927${uniqueSuffix}`;

  // 1. Create isolated store
  await page.goto("/signup");
  await page.getByLabel("Owner name").fill("Butcher Flow Owner");
  await page.getByLabel("Phone number").fill(ownerPhone);
  await page.getByLabel("4-digit PIN", { exact: true }).fill("2468");
  await page.getByLabel("Confirm 4-digit PIN").fill("2468");
  await page.getByRole("button", { name: /Next: Store details/i }).click();

  await page.getByLabel("Store name").fill("Kerala Butcher Shop");
  await page.getByRole("button", { name: /Create store/i }).click();
  await page.getByRole("link", { name: /Skip for now/i }).click();
  await page.waitForURL(/\/sell/);

  // 2. Add category & 2 products (Chicken + Eggs)
  await page.goto("/products/categories");
  await page.getByRole("button", { name: /Add category/i }).first().click();
  const catDialog = page.getByRole("dialog");
  await catDialog.getByLabel(/Category name/i).fill("Poultry");
  await catDialog.getByRole("button", { name: /Add category|Save/i }).click();
  await expect(catDialog).toBeHidden();

  await page.goto("/products/new");
  await page.getByLabel(/Product name/i).fill("Broiler Chicken");
  await page.getByLabel(/Price in rupees/i).fill("220");
  await page.getByRole("button", { name: /^Add product$/i }).click();
  await page.waitForURL(/\/products$/);

  await page.goto("/products/new");
  await page.getByLabel(/Product name/i).fill("Farm Eggs");
  await page.getByRole("radio", { name: "piece" }).click();
  await page.getByLabel(/Price in rupees/i).fill("7");
  await page.getByRole("button", { name: /^Add product$/i }).click();
  await page.waitForURL(/\/products$/);

  // 3. Quick checkout unchanged for Eggs (6 * ₹7 = ₹42) -> Bill B-000001
  await page.goto("/sell");
  await page.getByRole("button", { name: /Farm Eggs/i }).click();
  await page.getByRole("button", { name: "6 piece" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  await page.getByRole("button", { name: /Complete sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);
  await expect(page.getByText(/Bill B-000001/)).toBeVisible();

  // 4. Create Open Order T-1 (Broiler Chicken 1 kg = ₹220)
  await page.goto("/sell");
  await page.getByRole("button", { name: /Broiler Chicken/i }).click();
  await page.getByRole("button", { name: "1 kg" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  const cartDialog = page.getByRole("dialog");
  await cartDialog.getByLabel(/Butcher note/i).fill("Curry cut");
  await cartDialog.getByRole("button", { name: /Save as open order/i }).click();
  await expect(page.getByText("T-1")).toBeVisible();
  await page.getByRole("button", { name: /Back to Sell/i }).click();

  // 5. Create Open Order T-2 (Broiler Chicken 500g) and cancel after prep
  await page.getByRole("button", { name: /Broiler Chicken/i }).click();
  await page.getByRole("button", { name: "500g" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: /Checkout/i }).click();
  await page.getByRole("button", { name: /Save as open order/i }).click();
  await expect(page.getByText("T-2")).toBeVisible();
  await page.getByRole("button", { name: /Back to Sell/i }).click();

  // Verify Orders strip shows Queue (2)
  await expect(page.getByRole("link", { name: /Queue \(2\)/i })).toBeVisible();

  // 6. Open Butcher Queue: cancel T-2 after starting prep (never uses a bill number)
  await page.getByRole("link", { name: /Queue \(2\)/i }).click();
  await page.waitForURL(/\/orders\/queue/);
  const queueOverflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(queueOverflow.scroll).toBeLessThanOrEqual(queueOverflow.client + 1);
  const t2Card = page.getByRole("article", { name: "Order T-2" });
  await t2Card.getByRole("button", { name: /Start preparing/i }).click();
  await expect(t2Card.getByText("Preparing", { exact: true })).toBeVisible();
  await t2Card.getByRole("link", { name: /Details/i }).click();
  await page.waitForURL(/\/orders\//);
  await page.getByRole("button", { name: /Cancel order/i }).click();
  const cancelDialog = page.getByRole("dialog");
  await cancelDialog.getByRole("button", { name: "Customer left" }).click();
  await cancelDialog.getByRole("button", { name: /Confirm cancel/i }).click();
  await expect(page.getByText(/Cancelled: Customer left/i)).toBeVisible();

  // 7. Butcher Queue for T-1: Start preparing -> Enter final weight 1.25 kg -> Mark ready
  await page.goto("/orders/queue");
  const t1Card = page.getByRole("article", { name: "Order T-1" });
  await t1Card.getByRole("button", { name: /Start preparing/i }).click();
  await expect(t1Card.getByText("Preparing", { exact: true })).toBeVisible();

  await t1Card.getByRole("button", { name: /Weigh/i }).click();
  const weightSheet = page.getByRole("dialog");
  await weightSheet.getByRole("button", { name: "Backspace" }).click();
  await weightSheet.getByRole("button", { name: "1", exact: true }).click();
  await weightSheet.getByRole("button", { name: "Decimal point" }).click();
  await weightSheet.getByRole("button", { name: "2", exact: true }).click();
  await weightSheet.getByRole("button", { name: "5", exact: true }).click();
  await expect(weightSheet.getByText("₹275")).toBeVisible();
  await weightSheet.getByRole("button", { name: /Save weight/i }).click();
  await expect(weightSheet).toBeHidden();

  await t1Card.getByRole("button", { name: /Mark ready/i }).click();
  await expect(t1Card.getByText("Ready", { exact: true })).toBeVisible();

  // 8. Payment Pending: Collect payment for T-1 -> Bill B-000002 (not B-000003)
  await page.goto("/orders/pending");
  const pendingOverflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(pendingOverflow.scroll).toBeLessThanOrEqual(pendingOverflow.client + 1);
  await expect(page.getByText("T-1")).toBeVisible();
  await expect(page.getByText("₹275")).toBeVisible();
  await page.getByRole("button", { name: /Collect payment/i }).click();
  const paySheet = page.getByRole("dialog");
  await paySheet.getByRole("button", { name: /Complete Sale/i }).click();
  await page.waitForURL(/\/sell\/thank-you\//);
  await expect(page.getByText(/Bill B-000002/)).toBeVisible();
  await expect(page.getByText("₹275").first()).toBeVisible();
  await expect(page.getByTestId("canonical-invoice")).toBeVisible();

  // 9. Reports: Total sales ₹42 + ₹275 = ₹317, Orders & wait time shows 2 orders (1 completed, 1 cancelled/waste)
  await page.goto("/reports");
  await expect(page.getByTestId("reports-total-sales")).toHaveText("₹317");
  const ordersSection = page.getByRole("region", {
    name: /Orders and waiting time/i,
  });
  await expect(ordersSection).toBeVisible();
  await expect(ordersSection.getByText(/1 waste/i)).toBeVisible();
});

