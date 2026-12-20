import { describe, expect, it } from "vitest";
import { normalizeStorePhone, updateStoreSchema } from "./validation";

describe("store validation", () => {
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

