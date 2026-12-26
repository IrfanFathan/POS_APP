import { describe, expect, test } from "vitest";
import {
  computeLineTotalPaise,
  deriveGramsFromAmountPaise,
  formatBillNumber,
  formatGrams,
  formatIstTime,
  formatPaise,
  formatPaymentMode,
  formatRate,
  MIN_AMOUNT_ENTRY_PAISE,
} from "./format";

describe("formatPaise", () => {
  test("formats whole rupees in en-IN grouping without decimals", () => {
    expect(formatPaise(0)).toBe("₹0");
    expect(formatPaise(22000)).toBe("₹220");
    expect(formatPaise(142000)).toBe("₹1,420");
    expect(formatPaise(12500000)).toBe("₹1,25,000");
  });

  test("formats fractional paise with two decimals", () => {
    expect(formatPaise(22050)).toBe("₹220.50");
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(-50)).toBe("-₹0.50");
  });

  test("formats negative paise cleanly", () => {
    expect(formatPaise(-142000)).toBe("-₹1,420");
  });

  test("throws on non-integer or non-finite paise", () => {
    expect(() => formatPaise(220.5)).toThrow(/integer/);
    expect(() => formatPaise(Number.NaN)).toThrow(/integer/);
    expect(() => formatPaise(Number.POSITIVE_INFINITY)).toThrow(/integer/);
  });
});

describe("formatRate", () => {
  test("formats rate with unit suffix", () => {
    expect(formatRate(22000, "kg")).toBe("₹220/kg");
    expect(formatRate(700, "piece")).toBe("₹7/piece");
    expect(formatRate(8550, "pack")).toBe("₹85.50/pack");
  });
});

describe("formatGrams", () => {
  test("formats weights under 1kg in grams and >= 1kg in kg", () => {
    expect(formatGrams(0)).toBe("0g");
    expect(formatGrams(500)).toBe("500g");
    expect(formatGrams(1000)).toBe("1 kg");
    expect(formatGrams(1500)).toBe("1.5 kg");
    expect(formatGrams(1250)).toBe("1.25 kg");
  });

  test("throws on negative or non-integer grams", () => {
    expect(() => formatGrams(-100)).toThrow(/non-negative integer/);
    expect(() => formatGrams(1.5)).toThrow(/non-negative integer/);
  });
});

describe("computeLineTotalPaise", () => {
  test("computes integer paise for weight-based items including rounding", () => {
    expect(computeLineTotalPaise(0, 22000, "kg")).toBe(0);
    expect(computeLineTotalPaise(1000, 22000, "kg")).toBe(22000);
    expect(computeLineTotalPaise(500, 22000, "kg")).toBe(11000);
    expect(computeLineTotalPaise(333, 22000, "kg")).toBe(7326);
    expect(computeLineTotalPaise(500, 101, "kg")).toBe(51);
    expect(computeLineTotalPaise(333, 22100, "kg")).toBe(7359);
  });

  test("computes integer paise for piece and pack items", () => {
    expect(computeLineTotalPaise(6, 700, "piece")).toBe(4200);
    expect(computeLineTotalPaise(2, 12500, "pack")).toBe(25000);
  });

  test("throws on invalid quantities or prices", () => {
    expect(() => computeLineTotalPaise(-1, 700, "piece")).toThrow();
    expect(() => computeLineTotalPaise(1000, -1, "kg")).toThrow();
    expect(() => computeLineTotalPaise(1.5, 22000, "kg")).toThrow();
  });
});

describe("formatPaymentMode", () => {
  test("formats all POS payment modes cleanly including uppercase UPI", () => {
    expect(formatPaymentMode("cash")).toBe("Cash");
    expect(formatPaymentMode("upi")).toBe("UPI");
    expect(formatPaymentMode("credit")).toBe("Credit");
    expect(formatPaymentMode("split")).toBe("Split");
  });
});

describe("formatIstTime", () => {
  test("formats IST timestamps with uppercase AM/PM and handles invalid input", () => {
    expect(formatIstTime("2026-12-23T05:35:00Z")).toBe("11:05 AM");
    expect(formatIstTime("not-a-date")).toBe("");
  });
});

describe("formatBillNumber", () => {
  test("formats positive integer bill numbers as B-000123 and expands past 6 digits", () => {
    expect(formatBillNumber(1)).toBe("B-000001");
    expect(formatBillNumber(123)).toBe("B-000123");
    expect(formatBillNumber(123456)).toBe("B-123456");
    expect(formatBillNumber(1234567)).toBe("B-1234567");
  });

  test("throws on zero, negative, or non-integer bill numbers", () => {
    expect(() => formatBillNumber(0)).toThrow();
    expect(() => formatBillNumber(-5)).toThrow();
    expect(() => formatBillNumber(1.5)).toThrow();
  });
});

describe("deriveGramsFromAmountPaise (property-style verification)", () => {
  test("property check across Rs 1..2000/kg and Rs 10..10000: passes tolerance, exact amount total, and within 0.5g", () => {
    expect(MIN_AMOUNT_ENTRY_PAISE).toBe(1000);

    const samplePricesPaise = [
      100, 150, 700, 1550, 5000, 12000, 22000, 22100, 38000, 54321, 99900, 150000, 200000,
    ];
    const sampleAmountsPaise = [
      1000, 1100, 2500, 5000, 10000, 20000, 33300, 50000, 123400, 500000, 1000000,
    ];

    for (const unitPricePaise of samplePricesPaise) {
      for (const amountPaise of sampleAmountsPaise) {
        const derivedGrams = deriveGramsFromAmountPaise(amountPaise, unitPricePaise);
        expect(derivedGrams).toBeGreaterThanOrEqual(1);

        // Matches DB exact formula: round((grams * unit_price_paise) / 1000)
        const recomputedPaise = computeLineTotalPaise(derivedGrams, unitPricePaise, "kg");
        const tolerancePaise = Math.ceil(unitPricePaise / 2000) + 1;
        expect(Math.abs(amountPaise - recomputedPaise)).toBeLessThanOrEqual(tolerancePaise);

        // Exact continuous weight is within +/- 0.5 g of derived integer grams
        const exactGrams = (amountPaise * 1000) / unitPricePaise;
        expect(Math.abs(exactGrams - derivedGrams)).toBeLessThanOrEqual(0.5);
      }
    }
  });

  test("handles 1 g minimum boundary and rejects amount too small to buy 1 g", () => {
    // 100p at 100000p/kg -> 1 g exactly
    expect(deriveGramsFromAmountPaise(100, 100_000)).toBe(1);
    // 250p at 250000p/kg -> 1 g
    expect(deriveGramsFromAmountPaise(250, 250_000)).toBe(1);
    // 100p at 250000p/kg -> round(0.4) = 0 g -> must throw
    expect(() => deriveGramsFromAmountPaise(100, 250_000)).toThrow(/1 g/);
    // Zero price throws cleanly
    expect(() => deriveGramsFromAmountPaise(20000, 0)).toThrow();
  });
});
