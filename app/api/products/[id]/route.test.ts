// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUpdate = vi.fn();
const mockSingle = vi.fn();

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
    storage: {
      from: () => ({
        remove: vi.fn(async () => ({ error: null })),
      }),
    },
  }),
}));

import { PATCH } from "./route";

const limitedManager: ActiveStaff = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4",
  storeId: "11111111-1111-4111-8111-111111111111",
  storeName: "Malabar Poultry",
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
  name: "Limited Manager",
  phone: "9847000004",
  role: "manager",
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

const productId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

function makeRequest(body: unknown) {
  return new Request(`http://localhost:3000/api/products/${productId}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/products/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks managers without edit_price from changing product price (403)", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(limitedManager);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: true,
      },
      error: null,
    });

    const res = await PATCH(makeRequest({ pricePaise: 24000 }), {
      params: Promise.resolve({ id: productId }),
    });
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("blocks managers without edit_price from changing selling unit (403)", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(limitedManager);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Farm Eggs",
        unit: "piece",
        price_paise: 700,
        variants: [],
        image_path: null,
        is_active: true,
      },
      error: null,
    });

    const res = await PATCH(makeRequest({ unit: "kg" }), {
      params: Promise.resolve({ id: productId }),
    });
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("allows managers without edit_price to toggle active without changing price", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(limitedManager);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: true,
      },
      error: null,
    });
    mockSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: false,
      },
      error: null,
    });

    const res = await PATCH(
      makeRequest({ pricePaise: 22000, isActive: false }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({ is_active: false });
  });

  it("allows managers without edit_price to customize quick options and rejects conflicting default flags with 400", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(limitedManager);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: true,
        use_store_quick_defaults: true,
      },
      error: null,
    });

    const badRes = await PATCH(makeRequest({ quickWeightsG: [250, 500] }), {
      params: Promise.resolve({ id: productId }),
    });
    expect(badRes.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();

    mockGetActiveStaffContext.mockResolvedValueOnce(limitedManager);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: true,
        use_store_quick_defaults: true,
      },
      error: null,
    });
    mockSingle.mockResolvedValueOnce({
      data: {
        id: productId,
        category_id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
        variants: [],
        image_path: null,
        is_active: true,
        use_store_quick_defaults: false,
        quick_weights_g: [250, 500],
        quick_amounts_paise: [],
        quick_counts: null,
      },
      error: null,
    });

    const okRes = await PATCH(
      makeRequest({
        useStoreQuickDefaults: false,
        quickWeightsG: [250, 500],
        quickAmountsPaise: [],
      }),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(okRes.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({
      use_store_quick_defaults: false,
      quick_weights_g: [250, 500],
      quick_amounts_paise: [],
    });
  });
});

