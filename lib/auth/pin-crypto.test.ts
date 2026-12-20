// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { hashPin, verifyPin } from "./pin-crypto";

describe("pin-crypto", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("hashes and verifies a 4-digit PIN with random salt and server pepper", async () => {
    vi.stubEnv("PIN_PEPPER", "0123456789abcdef0123456789abcdef");

    const hashA = await hashPin("1234");
    const hashB = await hashPin("1234");

    expect(hashA).toMatch(/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPin("1234", hashA)).toBe(true);
    expect(await verifyPin("9999", hashA)).toBe(false);
  });

  test("rejects verification when pepper changes or hash format is malformed", async () => {
    vi.stubEnv("PIN_PEPPER", "0123456789abcdef0123456789abcdef");
    const hash = await hashPin("4321");

    vi.stubEnv("PIN_PEPPER", "fedcba9876543210fedcba9876543210");
    expect(await verifyPin("4321", hash)).toBe(false);
    expect(await verifyPin("4321", "bad-format")).toBe(false);
  });

  test("throws when PIN_PEPPER is missing or too short", async () => {
    vi.stubEnv("PIN_PEPPER", "short");
    await expect(hashPin("1234")).rejects.toThrow(/PIN_PEPPER/);
  });
});

