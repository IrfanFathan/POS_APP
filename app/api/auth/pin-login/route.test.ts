// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { mockAdminRpc, mockGetUserById, mockGenerateLink, mockVerifyOtp } =
  vi.hoisted(() => ({
    mockAdminRpc: vi.fn(),
    mockGetUserById: vi.fn(),
    mockGenerateLink: vi.fn(),
    mockVerifyOtp: vi.fn(),
  }));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mockAdminRpc,
    auth: {
      admin: {
        getUserById: mockGetUserById,
        generateLink: mockGenerateLink,
      },
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      verifyOtp: mockVerifyOtp,
    },
  }),
}));

import { hashPin } from "@/lib/auth/pin-crypto";
import { POST } from "./route";

function makeRequest(body: unknown) {
  return new Request("http://localhost:3000/api/auth/pin-login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.10" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/pin-login", () => {
  beforeEach(() => {
    vi.stubEnv("PIN_PEPPER", "0123456789abcdef0123456789abcdef");
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("rejects malformed phone or PIN with 400", async () => {
    const res = await POST(makeRequest({ phone: "123", pin: "12ab" }));
    expect(res.status).toBe(400);
  });

  test("blocks request with 429 when rate limit threshold is reached", async () => {
    mockAdminRpc.mockResolvedValueOnce({
      data: [{ phone_ip_failures: 5, ip_failures: 5 }],
      error: null,
    });

    const res = await POST(makeRequest({ phone: "9847000001", pin: "1234" }));
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.code).toBe("RATE_LIMITED");
  });

  test("returns uniform 401 without leaking inactive status or remaining tries on wrong PIN", async () => {
    const validHash = await hashPin("4321");

    mockAdminRpc
      .mockResolvedValueOnce({
        data: [{ phone_ip_failures: 0, ip_failures: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: "staff-1",
            store_id: "store-1",
            user_id: "user-1",
            name: "Arun",
            role: "cashier",
            is_active: false,
            pin_hash: validHash,
            failed_attempts: 2,
            lockout_count: 0,
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [{ failed_attempts: 3, remaining_attempts: 2, locked_until: null }],
        error: null,
      });

    const res = await POST(makeRequest({ phone: "9847000003", pin: "9999" }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.code).toBe("INVALID_CREDENTIALS");
    expect(json.error).toBe("Wrong phone or PIN.");
    expect(json.remainingAttempts).toBeUndefined();
  });

  test("fails closed with 500 if recording PIN failure errors", async () => {
    const validHash = await hashPin("4321");

    mockAdminRpc
      .mockResolvedValueOnce({
        data: [{ phone_ip_failures: 0, ip_failures: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: "staff-1",
            store_id: "store-1",
            user_id: "user-1",
            name: "Arun",
            role: "cashier",
            is_active: true,
            pin_hash: validHash,
            failed_attempts: 0,
            lockout_count: 0,
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { message: "db error" } });

    const res = await POST(makeRequest({ phone: "9847000003", pin: "9999" }));
    expect(res.status).toBe(500);
  });

  test("returns 403 INACTIVE only after valid PIN for deactivated staff", async () => {
    const validHash = await hashPin("1234");
    const staffRow = {
      staff_id: "staff-1",
      store_id: "store-1",
      user_id: "user-1",
      name: "Arun",
      role: "cashier",
      is_active: false,
      pin_hash: validHash,
      failed_attempts: 0,
      lockout_count: 0,
      locked_until: null,
    };

    mockAdminRpc
      .mockResolvedValueOnce({
        data: [{ phone_ip_failures: 0, ip_failures: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({ data: [staffRow], error: null })
      .mockResolvedValueOnce({ data: [staffRow], error: null });

    const res = await POST(makeRequest({ phone: "9847000003", pin: "1234" }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe("INACTIVE");
  });

  test("mints Supabase session cookies and returns staff info on valid PIN", async () => {
    const validHash = await hashPin("1234");
    const staffRow = {
      staff_id: "staff-1",
      store_id: "store-1",
      user_id: "user-1",
      name: "Ameen",
      role: "owner",
      is_active: true,
      pin_hash: validHash,
      failed_attempts: 0,
      lockout_count: 0,
      locked_until: null,
    };

    mockAdminRpc
      .mockResolvedValueOnce({
        data: [{ phone_ip_failures: 0, ip_failures: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({ data: [staffRow], error: null })
      .mockResolvedValueOnce({ data: [staffRow], error: null })
      .mockResolvedValue({ data: null, error: null });

    mockGetUserById.mockResolvedValueOnce({
      data: { user: { id: "user-1", email: "owner.demo@chickenshop.local" } },
      error: null,
    });
    mockGenerateLink.mockResolvedValueOnce({
      data: { properties: { hashed_token: "tok-hash" } },
      error: null,
    });
    mockVerifyOtp.mockResolvedValueOnce({ data: {}, error: null });

    const res = await POST(makeRequest({ phone: "+91 98470 00001", pin: "1234" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.staff.role).toBe("owner");
    expect(json.redirectTo).toBe("/sell");
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      token_hash: "tok-hash",
      type: "magiclink",
    });
  });
});
