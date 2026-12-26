import { describe, expect, it } from "vitest";
import {
  buildInvoicePreviewData,
  buildWhatsAppInvoiceText,
  buildWhatsAppInvoiceUrl,
} from "./template";

describe("Unified Invoice Template Engine", () => {
  it("computes kg/piece line totals, discount, split paid, and due accurately", () => {
    const invoice = buildInvoicePreviewData({
      storeName: "മലബാർ ചിക്കൻ (Malabar Poultry)",
      storeAddress: "Kozhikode, Kerala",
      storePhone: "9847000001",
      billHeader: "Fresh Halaled Daily",
      billFooter: "നന്ദി! വീണ്ടും വരൂ.",
      staffName: "Ameen",
      customerName: "Rahim ഹോട്ടൽ",
      customerPhone: "9847011223",
      customerBalancePaise: 50000,
      paymentMode: "split",
      discountPaise: 2000,
      paidPaise: 30000,
      items: [
        {
          id: "i1",
          productName: "നാടൻ കോഴി (Country Chicken)",
          unit: "kg",
          unitPricePaise: 38000,
          quantity: 1500,
          variants: ["കറി കട്ട്"],
        },
        {
          id: "i2",
          productName: "Farm Eggs",
          unit: "piece",
          unitPricePaise: 700,
          quantity: 10,
        },
      ],
    });

    // 1.5 kg * ₹380 = ₹570 (57000p) + 10 * ₹7 = ₹70 (7000p) -> Subtotal 64000p
    expect(invoice.subtotalPaise).toBe(64000);
    expect(invoice.discountPaise).toBe(2000);
    expect(invoice.totalPaise).toBe(62000);
    expect(invoice.paidPaise).toBe(30000);
    expect(invoice.duePaise).toBe(32000);
    expect(invoice.isPreview).toBe(true);
    expect(invoice.billNumber).toBe("PREVIEW");
  });

  it("formats mixed Malayalam & English invoice text consistently for WhatsApp", () => {
    const invoice = buildInvoicePreviewData({
      storeName: "മലബാർ ചിക്കൻ",
      storeAddress: "Kozhikode",
      storePhone: "9847000001",
      billHeader: "Fresh Chicken",
      billFooter: "Thank you!",
      staffName: "Arun",
      customerName: "കോട്ടയ്ക്കൽ തട്ടുകട",
      customerPhone: "+91 98470 11223",
      customerBalancePaise: 120000,
      paymentMode: "credit",
      discountPaise: 1000,
      paidPaise: 0,
      items: [
        {
          id: "i1",
          productName: "നാടൻ കോഴി (Country Chicken)",
          unit: "kg",
          unitPricePaise: 38000,
          quantity: 500,
          variants: ["തൊലി കളഞ്ഞത്"],
        },
      ],
    });
    invoice.billNumber = "B-000042";

    const text = buildWhatsAppInvoiceText(invoice);
    expect(text).toContain("*മലബാർ ചിക്കൻ*");
    expect(text).toContain("Fresh Chicken");
    expect(text).toContain("Kozhikode");
    expect(text).toContain("Ph: 9847000001");
    expect(text).toContain("Bill B-000042 • കോട്ടയ്ക്കൽ തട്ടുകട");
    expect(text).toContain("നാടൻ കോഴി (Country Chicken) [തൊലി കളഞ്ഞത്] (500g) • ₹380/kg — ₹190");
    expect(text).toContain("Subtotal: ₹190");
    expect(text).toContain("Discount: -₹10");
    expect(text).toContain("*Total: ₹180*");
    expect(text).toContain("Payment: Credit");
    expect(text).toContain("Due this bill: ₹180");
    expect(text).toContain("Balance due: ₹1,200");
    expect(text).toContain("Thank you!");

    const url = buildWhatsAppInvoiceUrl(invoice);
    expect(url).toContain("https://wa.me/919847011223?text=");
    expect(decodeURIComponent(url!.split("?text=")[1]!)).toBe(text);
  });

  it("uses fixed entered amount and formats WhatsApp amount-mode lines accurately", () => {
    const invoice = buildInvoicePreviewData({
      storeName: "Malabar Poultry",
      storeAddress: "Kozhikode",
      storePhone: "9847000001",
      billHeader: "",
      billFooter: "",
      staffName: "Ameen",
      customerName: "Walk-in",
      customerPhone: "9847011223",
      customerBalancePaise: 0,
      paymentMode: "cash",
      discountPaise: 0,
      paidPaise: 20000,
      items: [
        {
          id: "i1",
          productName: "Broiler Chicken",
          unit: "kg",
          unitPricePaise: 22000,
          entryMode: "amount",
          quantity: 909,
          lineTotalPaise: 20000,
          variants: ["Curry cut"],
          actualWeightG: 950,
        },
      ],
    });

    // Even though 909g * ₹220/kg = ₹199.98 (19998p), and actualWeightG is 950g,
    // amount-mode line keeps exact ₹200 (20000p) and preserves weighed grams
    expect(invoice.subtotalPaise).toBe(20000);
    expect(invoice.totalPaise).toBe(20000);
    expect(invoice.items[0]?.actualWeightG).toBe(950);
    const text = buildWhatsAppInvoiceText(invoice);
    expect(text).toContain(
      "Broiler Chicken [Curry cut] ₹200 (about 909 g at ₹220/kg)",
    );
  });
});

