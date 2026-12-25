// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockVerifyPin = vi.fn();
const mockHashPin = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/auth/pin-crypto", () => ({
  verifyPin: (...args: unknown[]) => mockVerifyPin(...args),
  hashPin: (...args: unknown[]) => mockHashPin(...args),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mockAdminRpc,
  }),
}));

import { POST } from "./route";

const activeCashier: ActiveStaff = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
  storeId: "11111111-1111-4111-8111-111111111111",
  storeName: "Malabar Poultry",
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
  name: "Arun Kumar",
  phone: "9847000003",
  role: "cashier",
  canEditPrice: false,
  canVoid: false,
  canDiscount: false,
  canViewReports: false,
  canCreateOrder: true,
  canMarkReady: false,
  canEditOrderWeight: true,
  canCancelOrder: false,
  isActive: true,
};

function makeRequest(body: unknown) {
  return new Request("http://localhost:3000/api/auth/change-pin", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/change-pin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(null);
    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(401);
  });

  it("rejects reusing the same PIN with 400", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    const res = await POST(makeRequest({ currentPin: "1234", newPin: "1234" }));
    expect(res.status).toBe(400);
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("returns 429 when staff PIN is currently locked out", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc.mockResolvedValueOnce({
      data: [
        {
          staff_id: activeCashier.id,
          is_active: true,
          pin_hash: "scrypt$old$hash",
          locked_until: new Date(Date.now() + 10 * 60_000).toISOString(),
        },
      ],
      error: null,
    });

    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(429);
    expect(mockVerifyPin).not.toHaveBeenCalled();
  });

  it("records failure and returns 401 when current PIN is wrong", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: activeCashier.id,
            is_active: true,
            pin_hash: "scrypt$old$hash",
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ remaining_attempts: 4, locked_until: null }],
        error: null,
      });
    mockVerifyPin.mockResolvedValueOnce(false);

    const res = await POST(makeRequest({ currentPin: "9999", newPin: "5678" }));
    expect(res.status).toBe(401);
    expect(mockAdminRpc).toHaveBeenNthCalledWith(2, "admin_record_pin_failure", {
      p_staff_id: activeCashier.id,
    });
    expect(mockHashPin).not.toHaveBeenCalled();
  });

  it("returns 429 when wrong current PIN triggers lockout", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: activeCashier.id,
            is_active: true,
            pin_hash: "scrypt$old$hash",
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            remaining_attempts: 0,
            locked_until: new Date(Date.now() + 15 * 60_000).toISOString(),
          },
        ],
        error: null,
      });
    mockVerifyPin.mockResolvedValueOnce(false);

    const res = await POST(makeRequest({ currentPin: "9999", newPin: "5678" }));
    expect(res.status).toBe(429);
  });

  it("updates PIN hash and resets failure counter on valid current PIN", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: activeCashier.id,
            is_active: true,
            pin_hash: "scrypt$old$hash",
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    mockVerifyPin.mockResolvedValueOnce(true);
    mockHashPin.mockResolvedValueOnce("scrypt$new$hash");

    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(200);
    expect(mockAdminRpc).toHaveBeenNthCalledWith(2, "admin_upsert_staff_pin", {
      p_staff_id: activeCashier.id,
      p_pin_hash: "scrypt$new$hash",
    });
    expect(mockAdminRpc).toHaveBeenNthCalledWith(3, "admin_reset_pin_failures", {
      p_staff_id: activeCashier.id,
    });
  });

  it("returns 500 when admin_reset_pin_failures fails", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: activeCashier.id,
            is_active: true,
            pin_hash: "scrypt$old$hash",
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "DB error" } });
    mockVerifyPin.mockResolvedValueOnce(true);
    mockHashPin.mockResolvedValueOnce("scrypt$new$hash");

    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(500);
  });

  it("returns 403 when staff record is inactive or mismatched", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc.mockResolvedValueOnce({
      data: [
        {
          staff_id: activeCashier.id,
          is_active: false,
          pin_hash: "scrypt$old$hash",
          locked_until: null,
        },
      ],
      error: null,
    });

    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(403);
    expect(mockVerifyPin).not.toHaveBeenCalled();
  });

  it("returns 500 when admin_upsert_staff_pin fails", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(activeCashier);
    mockAdminRpc
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: activeCashier.id,
            is_active: true,
            pin_hash: "scrypt$old$hash",
            locked_until: null,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { message: "DB error" } });
    mockVerifyPin.mockResolvedValueOnce(true);
    mockHashPin.mockResolvedValueOnce("scrypt$new$hash");

    const res = await POST(makeRequest({ currentPin: "1234", newPin: "5678" }));
    expect(res.status).toBe(500);
  });
});

