// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockMaybeSingle = vi.fn();
const mockSingle = vi.fn();
const mockUpdate = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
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
      update: (payload: unknown) => {
        mockUpdate(payload);
        return {
          eq: () => ({
            eq: () => ({
              select: () => ({
                single: mockSingle,
              }),
            }),
          }),
        };
      },
    }),
  }),
}));

import { PATCH } from "./route";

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
  return new Request(`http://localhost:3000/api/staff/${targetId}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/staff/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-owners with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "manager",
    });

    const res = await PATCH(
      makeRequest({
        role: "cashier",
        canEditPrice: false,
        canVoid: false,
        canDiscount: true,
        canViewReports: false,
      }),
      { params: Promise.resolve({ id: targetId }) },
    );
    expect(res.status).toBe(403);
  });

  it("blocks editing owner accounts", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: ownerActor.id,
        store_id: ownerActor.storeId,
        role: "owner",
        is_active: true,
      },
      error: null,
    });

    const res = await PATCH(
      makeRequest({
        role: "manager",
        canEditPrice: true,
        canVoid: false,
        canDiscount: false,
        canViewReports: false,
      }),
      { params: Promise.resolve({ id: ownerActor.id }) },
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when staff member is outside actor store", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });

    const res = await PATCH(
      makeRequest({
        role: "manager",
        canEditPrice: true,
        canVoid: true,
        canDiscount: true,
        canViewReports: true,
      }),
      { params: Promise.resolve({ id: targetId }) },
    );
    expect(res.status).toBe(404);
  });

  it("updates permissions and coerces restricted cashier flags to false", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        role: "cashier",
        is_active: true,
      },
      error: null,
    });
    mockSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        name: "Arun",
        phone: "9847000003",
        role: "cashier",
        can_edit_price: false,
        can_void: false,
        can_discount: true,
        can_view_reports: false,
        can_create_order: true,
        can_mark_ready: false,
        can_edit_order_weight: true,
        can_cancel_order: false,
        is_active: true,
      },
      error: null,
    });

    const res = await PATCH(
      makeRequest({
        role: "cashier",
        canEditPrice: true,
        canVoid: true,
        canDiscount: true,
        canViewReports: true,
      }),
      { params: Promise.resolve({ id: targetId }) },
    );

    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({
      role: "cashier",
      can_edit_price: false,
      can_void: false,
      can_discount: true,
      can_view_reports: false,
      can_create_order: true,
      can_mark_ready: false,
      can_edit_order_weight: true,
      can_cancel_order: false,
    });
  });
});

