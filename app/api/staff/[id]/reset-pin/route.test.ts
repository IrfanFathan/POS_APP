// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockMaybeSingle = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/auth/pin-crypto", () => ({
  hashPin: vi.fn(async () => "scrypt$reset$hash"),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mockMaybeSingle,
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mockAdminRpc,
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

const targetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";

function makeRequest(body: unknown) {
  return new Request(`http://localhost:3000/api/staff/${targetId}/reset-pin`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/staff/[id]/reset-pin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-owners with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "cashier",
    });

    const res = await POST(makeRequest({ pin: "1234" }), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(403);
  });

  it("prevents resetting owner PIN via staff detail", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: ownerActor.id, role: "owner", is_active: true },
      error: null,
    });

    const res = await POST(makeRequest({ pin: "5678" }), {
      params: Promise.resolve({ id: ownerActor.id }),
    });
    expect(res.status).toBe(400);
  });

  it("resets PIN hash and clears lockout failures for store staff", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: targetId, role: "cashier", is_active: true },
      error: null,
    });
    mockAdminRpc.mockResolvedValue({ data: null, error: null });

    const res = await POST(makeRequest({ pin: "5678" }), {
      params: Promise.resolve({ id: targetId }),
    });

    expect(res.status).toBe(200);
    expect(mockAdminRpc).toHaveBeenNthCalledWith(1, "admin_upsert_staff_pin", {
      p_staff_id: targetId,
      p_pin_hash: "scrypt$reset$hash",
    });
    expect(mockAdminRpc).toHaveBeenNthCalledWith(2, "admin_reset_pin_failures", {
      p_staff_id: targetId,
    });
  });
});

