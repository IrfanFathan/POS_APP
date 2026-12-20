// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const {
  mockAdminRpc,
  mockCreateUser,
  mockDeleteUser,
  mockGenerateLink,
  mockVerifyOtp,
  mockFrom,
  mockDeleteEq,
} = vi.hoisted(() => ({
  mockAdminRpc: vi.fn(),
  mockCreateUser: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockGenerateLink: vi.fn(),
  mockVerifyOtp: vi.fn(),
  mockFrom: vi.fn(),
  mockDeleteEq: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mockAdminRpc,
    from: mockFrom,
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser,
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

import { POST } from "./route";

function makeRequest(
  body: unknown,
  contentType = "application/json",
  extraHeaders: Record<string, string> = {},
) {
  return new Request("http://localhost:3000/api/auth/owner-signup", {
    method: "POST",
    headers: {
      "content-type": contentType,
      "x-real-ip": "203.0.113.10",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/owner-signup", () => {
  beforeEach(() => {
    vi.stubEnv("PIN_PEPPER", "0123456789abcdef0123456789abcdef");
    vi.clearAllMocks();
    mockFrom.mockImplementation(() => ({
      delete: () => ({ eq: mockDeleteEq }),
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("rejects non-JSON content-type with 415 and cross-site requests with 403", async () => {
    const res415 = await POST(makeRequest({}, "text/plain"));
    expect(res415.status).toBe(415);

    const res403 = await POST(
      makeRequest({}, "application/json", { "sec-fetch-site": "cross-site" }),
    );
    expect(res403.status).toBe(403);
  });

  test("rejects missing fields or invalid phone with 400", async () => {
    const res = await POST(
      makeRequest({
        ownerName: "",
        ownerPhone: "123",
        pin: "1234",
        storeName: "Malabar Poultry",
      }),
    );
    expect(res.status).toBe(400);
  });

  test("rate limits after 5 recent signup attempts per IP", async () => {
    mockAdminRpc.mockResolvedValueOnce({ data: 5, error: null });

    const res = await POST(
      makeRequest({
        ownerName: "Ameen",
        ownerPhone: "9847000001",
        pin: "1234",
        storeName: "Malabar Poultry",
      }),
    );
    expect(res.status).toBe(429);
  });

  test("returns 409 when owner phone already exists", async () => {
    mockAdminRpc
      .mockResolvedValueOnce({ data: 0, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: [{ staff_id: "existing" }], error: null });

    const res = await POST(
      makeRequest({
        ownerName: "Ameen",
        ownerPhone: "9847000001",
        pin: "1234",
        storeName: "Malabar Poultry",
      }),
    );
    expect(res.status).toBe(409);
  });

  test("creates store, owner staff, hashed PIN, and session atomically on success", async () => {
    mockAdminRpc
      .mockResolvedValueOnce({ data: 0, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({
        data: [{ store_id: "store-123", staff_id: "staff-123" }],
        error: null,
      });

    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });
    mockGenerateLink.mockResolvedValueOnce({
      data: { properties: { hashed_token: "tok" } },
      error: null,
    });
    mockVerifyOtp.mockResolvedValueOnce({ data: {}, error: null });

    const res = await POST(
      makeRequest({
        ownerName: "Rasheed K",
        ownerPhone: "+91 98470 11223",
        pin: "1234",
        storeName: "Malabar Poultry",
        address: "Market Road, Kozhikode",
      }),
    );

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      storeId: "store-123",
      staffId: "staff-123",
      role: "owner",
    });
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      token_hash: "tok",
      type: "magiclink",
    });
  });

  test("cleans up store, staff, and auth user if verifyOtp fails after RPC", async () => {
    mockAdminRpc
      .mockResolvedValueOnce({ data: 0, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({
        data: [{ store_id: "store-rb", staff_id: "staff-rb" }],
        error: null,
      });

    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "user-rb" } },
      error: null,
    });
    mockGenerateLink.mockResolvedValueOnce({
      data: { properties: { hashed_token: "tok" } },
      error: null,
    });
    mockVerifyOtp.mockResolvedValueOnce({
      data: null,
      error: { message: "otp fail" },
    });

    const res = await POST(
      makeRequest({
        ownerName: "Rasheed K",
        ownerPhone: "9847011223",
        pin: "1234",
        storeName: "Malabar Poultry",
      }),
    );

    expect(res.status).toBe(500);
    expect(mockDeleteEq).toHaveBeenCalledWith("store_id", "store-rb");
    expect(mockDeleteEq).toHaveBeenCalledWith("id", "store-rb");
    expect(mockDeleteUser).toHaveBeenCalledWith("user-rb");
  });

  test("returns 503 SERVER_MISCONFIGURED when Supabase gateway rejects API key with 401", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAdminRpc.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Invalid API key",
        code: "UNAUTHORIZED_INVALID_API_KEY",
        status: 401,
      },
    });

    const res = await POST(
      makeRequest({
        ownerName: "Rasheed K",
        ownerPhone: "9847011223",
        pin: "1234",
        storeName: "Malabar Poultry",
      }),
    );

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "Server configuration error. Please try again shortly.",
      code: "SERVER_MISCONFIGURED",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      "[owner-signup] step failed",
      expect.objectContaining({
        step: "count_signup_attempts",
        code: "UNAUTHORIZED_INVALID_API_KEY",
        status: 401,
      }),
    );
    errorSpy.mockRestore();
  });
});
