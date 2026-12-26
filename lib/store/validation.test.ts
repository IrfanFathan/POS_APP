import { describe, expect, it } from "vitest";
import {
  normalizeStorePhone,
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
  updateStoreSchema,
} from "./validation";

describe("store validation", () => {
  it("exposes expected store default quick options", () => {
    expect(STORE_DEFAULT_QUICK_WEIGHTS_G).toEqual([100, 200, 250, 500, 1000, 2000]);
    expect(STORE_DEFAULT_QUICK_AMOUNTS_PAISE).toEqual([10000, 20000, 50000]);
    expect(STORE_DEFAULT_QUICK_COUNTS).toEqual([1, 6, 12, 30]);
  });
  it("accepts valid Indian mobile and landline numbers and rejects short numbers", () => {
    expect(
      updateStoreSchema.safeParse({
        name: "Malabar Poultry",
        address: "Market Road, Kozhikode",
        phone: "+91 98470 00001",
        billFooter: "Thank you!",
      }).success,
    ).toBe(true);

    expect(
      updateStoreSchema.safeParse({
        name: "Malabar Poultry",
        address: "",
        phone: "0495-2724455",
        billFooter: "",
      }).success,
    ).toBe(true);

    expect(
      updateStoreSchema.safeParse({
        name: "Malabar Poultry",
        address: "",
        phone: "12345",
        billFooter: "",
      }).success,
    ).toBe(false);

    expect(
      updateStoreSchema.safeParse({
        name: "Malabar Poultry",
        address: "",
        phone: "abc1234567890def",
        billFooter: "",
      }).success,
    ).toBe(false);
  });

  it("normalizes store phone cleanly", () => {
    expect(normalizeStorePhone("+91 98470 00001")).toBe("9847000001");
    expect(normalizeStorePhone("0495-272-4455")).toBe("04952724455");
    expect(normalizeStorePhone("   ")).toBe("");
  });
});

