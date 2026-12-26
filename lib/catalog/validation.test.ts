import { describe, expect, it } from "vitest";
import {
  createProductSchema,
  normalizeQuickOptionsList,
  normalizeVariants,
  paiseToRupeeInput,
  parseRupeesToPaise,
  updateProductSchema,
} from "./validation";

describe("catalog validation helpers", () => {
  it("parses rupee strings into exact integer paise without floats", () => {
    expect(parseRupeesToPaise("220")).toBe(22000);
    expect(parseRupeesToPaise("220.5")).toBe(22050);
    expect(parseRupeesToPaise("220.05")).toBe(22005);
    expect(parseRupeesToPaise("0")).toBe(0);
    expect(parseRupeesToPaise("-10")).toBeNull();
    expect(parseRupeesToPaise("10.123")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
    expect(parseRupeesToPaise("")).toBeNull();
  });

  it("formats paise cleanly for input editing", () => {
    expect(paiseToRupeeInput(22000)).toBe("220");
    expect(paiseToRupeeInput(22050)).toBe("220.50");
    expect(paiseToRupeeInput(22005)).toBe("220.05");
  });

  it("deduplicates variants case-insensitively", () => {
    expect(
      normalizeVariants([" Skin on ", "skin on", "Curry cut", ""]),
    ).toEqual(["Skin on", "Curry cut"]);
  });

  it("validates quick weights, amounts, and counts (sorted unique integers, max 6, empty allowed)", () => {
    expect(normalizeQuickOptionsList([500, 100, 500, 250])).toEqual([100, 250, 500]);
    expect(normalizeQuickOptionsList([])).toEqual([]);

    const validCustom = updateProductSchema.safeParse({
      categoryId: "11111111-1111-4111-8111-111111111111",
      name: "Broiler Chicken",
      unit: "kg",
      useStoreQuickDefaults: false,
      quickWeightsG: [250, 500],
      quickAmountsPaise: [10000, 20000],
      quickCounts: [],
      isActive: true,
    });
    expect(validCustom.success).toBe(true);

    const tooMany = createProductSchema.safeParse({
      categoryId: "11111111-1111-4111-8111-111111111111",
      name: "Broiler Chicken",
      unit: "kg",
      pricePaise: 22000,
      useStoreQuickDefaults: false,
      quickWeightsG: [100, 200, 250, 500, 1000, 2000, 3000],
    });
    expect(tooMany.success).toBe(false);

    const tooSmallAmount = updateProductSchema.safeParse({
      categoryId: "11111111-1111-4111-8111-111111111111",
      name: "Broiler Chicken",
      unit: "kg",
      useStoreQuickDefaults: false,
      quickAmountsPaise: [900],
    });
    expect(tooSmallAmount.success).toBe(false);
  });
});

