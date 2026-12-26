// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: () => ({
      update: (payload: unknown) => {
        mockUpdate(payload);
        return {
          eq: (column: string, value: string) => {
            mockEq(column, value);
            return {
              select: () => ({
                single: mockSingle,
              }),
            };
          },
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

function makeRequest(body: unknown) {
  return new Request("http://localhost:3000/api/store", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(null);
    const res = await PATCH(
      makeRequest({ name: "Test", address: "", phone: "", billFooter: "" }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects managers and cashiers with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "manager",
    });
    const res = await PATCH(
      makeRequest({ name: "Test", address: "", phone: "", billFooter: "" }),
    );
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("validates store details and updates owner store row", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockSingle.mockResolvedValueOnce({
      data: {
        id: ownerActor.storeId,
        name: "Malabar Fresh Poultry",
        address: "Market Road, Kozhikode",
        phone: "04952724455",
        bill_footer: "Fresh daily!",
        timezone: "Asia/Kolkata",
        default_pricing_basis: "final_weight",
        order_warn_minutes: 10,
        order_urgent_minutes: 20,
      },
      error: null,
    });

    const res = await PATCH(
      makeRequest({
        name: "Malabar Fresh Poultry",
        address: "Market Road, Kozhikode",
        phone: "0495-272-4455",
        billFooter: "Fresh daily!",
      }),
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({
      name: "Malabar Fresh Poultry",
      address: "Market Road, Kozhikode",
      phone: "04952724455",
      bill_footer: "Fresh daily!",
      timezone: "Asia/Kolkata",
      default_pricing_basis: "final_weight",
      order_warn_minutes: 10,
      order_urgent_minutes: 20,
    });
    expect(mockEq).toHaveBeenCalledWith("id", ownerActor.storeId);
    const json = (await res.json()) as { store?: { billFooter: string } };
    expect(json.store?.billFooter).toBe("Fresh daily!");
  });

  it("rejects blank store name with 400", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    const res = await PATCH(
      makeRequest({ name: "   ", address: "", phone: "", billFooter: "" }),
    );
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("blocks cashiers and saves valid store default quick options for owner", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "cashier",
    });
    const cashierRes = await PATCH(
      makeRequest({
        name: "Malabar Poultry",
        address: "",
        phone: "",
        billFooter: "",
        quickWeightsG: [250, 500],
      }),
    );
    expect(cashierRes.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();

    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockSingle.mockResolvedValueOnce({
      data: {
        id: ownerActor.storeId,
        name: "Malabar Poultry",
        address: "",
        phone: "",
        bill_footer: "",
        timezone: "Asia/Kolkata",
        default_pricing_basis: "final_weight",
        order_warn_minutes: 10,
        order_urgent_minutes: 20,
        quick_weights_g: [250, 500],
        quick_amounts_paise: [10000, 20000],
        quick_counts: [1, 6],
      },
      error: null,
    });

    const okRes = await PATCH(
      makeRequest({
        name: "Malabar Poultry",
        address: "",
        phone: "",
        billFooter: "",
        quickWeightsG: [250, 500],
        quickAmountsPaise: [10000, 20000],
        quickCounts: [1, 6],
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        quick_weights_g: [250, 500],
        quick_amounts_paise: [10000, 20000],
        quick_counts: [1, 6],
      }),
    );
  });
});

