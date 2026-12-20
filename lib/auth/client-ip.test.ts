// @vitest-environment node
import { describe, expect, test } from "vitest";
import { getClientIp } from "./client-ip";

describe("getClientIp", () => {
  test("prefers proxy-overwritten single-IP headers and validates IP format", () => {
    const req = new Request("http://localhost/api/auth/pin-login", {
      headers: {
        "x-forwarded-for": "10.0.0.1, 203.0.113.5",
        "x-vercel-forwarded-for": "198.51.100.7",
      },
    });
    expect(getClientIp(req)).toBe("198.51.100.7");
  });

  test("takes rightmost hop from x-forwarded-for and ignores spoofed invalid IPs", () => {
    const valid = new Request("http://localhost/api/auth/pin-login", {
      headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.9" },
    });
    expect(getClientIp(valid)).toBe("203.0.113.9");

    const invalid = new Request("http://localhost/api/auth/pin-login", {
      headers: { "x-forwarded-for": "not-an-ip" },
    });
    expect(getClientIp(invalid)).toBeNull();
  });
});
