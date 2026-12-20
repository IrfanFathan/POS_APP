import { describe, expect, test } from "vitest";
import { normalizeIndianPhone, pinSchema } from "./phone";

describe("normalizeIndianPhone", () => {
  test("normalizes 10-digit numbers with spaces, dashes, or +91 prefix", () => {
    expect(normalizeIndianPhone("98470 12345")).toBe("9847012345");
    expect(normalizeIndianPhone("+91 98470-12345")).toBe("9847012345");
    expect(normalizeIndianPhone("09847012345")).toBe("9847012345");
  });

  test("rejects invalid or too-short phone inputs", () => {
    expect(normalizeIndianPhone("12345")).toBeNull();
    expect(normalizeIndianPhone("abc9847012345")).toBeNull();
    expect(normalizeIndianPhone("")).toBeNull();
  });
});

describe("pinSchema", () => {
  test("accepts 4 numeric digits and rejects others", () => {
    expect(pinSchema.safeParse("0429").success).toBe(true);
    expect(pinSchema.safeParse("123").success).toBe(false);
    expect(pinSchema.safeParse("12a4").success).toBe(false);
    expect(pinSchema.safeParse("12345").success).toBe(false);
  });
});

