// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockAdminRpc = vi.fn();
const mockCreateUser = vi.fn();
const mockDeleteUser = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/auth/pin-crypto", () => ({
  hashPin: vi.fn(async () => "scrypt$mock$hash"),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mockAdminRpc,
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser,
      },
    },
  }),
}));

import { POST } from "./route";

const ownerActor: ActiveStaff = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  storeId: "11111111-1111-4111-8111-111111111111",
  storeName: "Malabar Poultry",
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  name: "Rasheed K",
  phone: "9847000001",
  role: "owner",
  canEditPrice: true,
  canVoid: true,
  canDiscount: true,
  canViewReports: true,
  canCreateOrder: true,
  canMarkReady: true,
  canEditOrderWeight: true,
  canCancelOrder: true,
  isActive: true,
};

function makeRequest(body: unknown) {
  return new Request("http://localhost:3000/api/staff/invite", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/staff/invite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated callers with 401", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(null);
    const res = await POST(
      makeRequest({
        name: "Karthik",
        phone: "9847011223",
        role: "cashier",
        pin: "4821",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects managers and cashiers with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "manager",
    });
    const res = await POST(
      makeRequest({
        name: "Karthik",
        phone: "9847011223",
        role: "cashier",
        pin: "4821",
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns 409 when phone already exists", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockAdminRpc.mockResolvedValueOnce({
      data: [{ staff_id: "existing-id" }],
      error: null,
    });

    const res = await POST(
      makeRequest({
        name: "Karthik",
        phone: "9847011223",
        role: "cashier",
        pin: "4821",
      }),
    );
    expect(res.status).toBe(409);
    expect(mockCreateUser).not.toHaveBeenCalled();
  });

  it("creates staff atomically scoped to owner store and coerces cashier permissions", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockAdminRpc
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({
        data: [
          {
            staff_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5",
            store_id: ownerActor.storeId,
            user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
            name: "Karthik S",
            phone: "9847011223",
            role: "cashier",
            can_edit_price: false,
            can_void: false,
            can_discount: true,
            can_view_reports: false,
            is_active: true,
          },
        ],
        error: null,
      });
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5" } },
      error: null,
    });

    const res = await POST(
      makeRequest({
        name: "Karthik S",
        phone: "+91 98470 11223",
        role: "cashier",
        pin: "4821",
        canEditPrice: true,
        canVoid: true,
        canDiscount: true,
        canViewReports: true,
      }),
    );

    expect(res.status).toBe(201);
    expect(mockAdminRpc).toHaveBeenLastCalledWith(
      "admin_create_staff_with_pin",
      expect.objectContaining({
        p_store_id: ownerActor.storeId,
        p_phone: "9847011223",
        p_role: "cashier",
        p_can_edit_price: false,
        p_can_void: false,
        p_can_discount: true,
        p_can_view_reports: false,
      }),
    );
  });

  it("rolls back auth user when RPC fails", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockAdminRpc
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "50000" } });
    mockCreateUser.mockResolvedValueOnce({
      data: { user: { id: "orphan-uid" } },
      error: null,
    });

    const res = await POST(
      makeRequest({
        name: "Karthik S",
        phone: "9847011223",
        role: "manager",
        pin: "4821",
      }),
    );

    expect(res.status).toBe(500);
    expect(mockDeleteUser).toHaveBeenCalledWith("orphan-uid");
  });
});

