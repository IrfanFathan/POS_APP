import { describe, expect, it } from "vitest";
import {
  buildWhatsAppBillUrl,
  computeDiscountPaise,
  saleItemInputSchema,
} from "./validation";

describe("sales validation helpers", () => {
  it("computes INR and percentage discounts accurately in integer paise", () => {
    expect(computeDiscountPaise(100000, "50", "inr")).toBe(5000);
    expect(computeDiscountPaise(100000, "2000", "inr")).toBe(100000);
    expect(computeDiscountPaise(100000, "10", "pct")).toBe(10000);
    expect(computeDiscountPaise(33333, "10", "pct")).toBe(3333);
    expect(computeDiscountPaise(100000, "150", "pct")).toBe(100000);
    expect(computeDiscountPaise(100000, "abc", "inr")).toBe(0);
  });

  it("builds valid WhatsApp bill links and returns null without phone", () => {
    expect(
      buildWhatsAppBillUrl({
        phone: null,
        storeName: "Malabar Poultry",
        billNumber: "B-000123",
        customerName: "Suresh",
        totalPaise: 50000,
        paidPaise: 50000,
        duePaise: 0,
        newBalancePaise: 0,
        items: [],
        billFooter: "Thanks!",
      }),
    ).toBeNull();

    const url = buildWhatsAppBillUrl({
      phone: "+91 98470 11223",
      storeName: "Malabar Poultry",
      billNumber: "B-000123",
      customerName: "Rahim Hotel",
      totalPaise: 27500,
      paidPaise: 10000,
      duePaise: 17500,
      newBalancePaise: 125000,
      items: [
        {
          productName: "Broiler Chicken",
          unit: "kg",
          quantity: 1250,
          lineTotalPaise: 27500,
        },
      ],
      billFooter: "Thank you!",
    });

    expect(url).toContain("https://wa.me/919847011223?text=");
    expect(decodeURIComponent(url!)).toContain("Bill B-000123 • Rahim Hotel");
    expect(decodeURIComponent(url!)).toContain("Broiler Chicken (1.25 kg)");
    expect(decodeURIComponent(url!)).toContain("Due this bill: ₹175");
  });

  it("includes custom thank-you WhatsApp template placeholders when configured", () => {
    const url = buildWhatsAppBillUrl({
      phone: "9847011223",
      storeName: "Malabar Poultry",
      billNumber: "B-000123",
      customerName: "Rahim Hotel",
      totalPaise: 27500,
      paidPaise: 10000,
      duePaise: 17500,
      newBalancePaise: 125000,
      items: [],
      whatsappTemplate:
        "നന്ദി {customer}! {store} ബിൽ {total} (ബാക്കി {due}).",
      billFooter: "Fresh daily!",
    });

    const decoded = decodeURIComponent(url!);
    expect(decoded).toContain(
      "നന്ദി Rahim Hotel! Malabar Poultry ബിൽ ₹275 (ബാക്കി ₹175).",
    );
    expect(decoded).toContain("Fresh daily!");
  });

  it("validates amount-mode sale items with Rs 10 minimum and formats amount-mode WhatsApp lines", () => {
    expect(
      saleItemInputSchema.safeParse({
        productId: "11111111-1111-4111-8111-111111111111",
        entryMode: "amount",
        amountPaise: 20000,
        quantity: 909,
        options: { variants: ["Curry cut"] },
      }).success,
    ).toBe(true);

    expect(
      saleItemInputSchema.safeParse({
        productId: "11111111-1111-4111-8111-111111111111",
        entryMode: "amount",
        amountPaise: 900,
        quantity: 41,
      }).success,
    ).toBe(false);

    const url = buildWhatsAppBillUrl({
      phone: "9847011223",
      storeName: "Malabar Poultry",
      billNumber: "B-000124",
      customerName: "Walk-in",
      totalPaise: 20000,
      paidPaise: 20000,
      duePaise: 0,
      newBalancePaise: 0,
      items: [
        {
          productName: "Broiler Chicken",
          unit: "kg",
          unitPricePaise: 22000,
          entryMode: "amount",
          quantity: 909,
          lineTotalPaise: 20000,
        },
      ],
      billFooter: "",
    });
    expect(decodeURIComponent(url!)).toContain(
      "Broiler Chicken ₹200 (about 909 g at ₹220/kg)",
    );
  });
});

