import { describe, expect, it } from "vitest";
import {
  normalizeVariants,
  paiseToRupeeInput,
  parseRupeesToPaise,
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
});

