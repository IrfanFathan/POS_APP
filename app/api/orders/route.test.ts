// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    rpc: mockRpc,
  }),
}));

import { POST as completeOrderPost } from "./[id]/complete/route";
import { POST as createOrderPost } from "./route";

const cashierCanOrder: ActiveStaff = {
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

function makeJsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("Open Orders API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks order creation when staff lacks create_order permission", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...cashierCanOrder,
      canCreateOrder: false,
    });

    const res = await createOrderPost(
      makeJsonRequest("http://localhost:3000/api/orders", {
        customerId: null,
        notes: "",
        discountPaise: 0,
        items: [
          {
            productId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
            quantity: 1000,
          },
        ],
      }),
    );

    expect(res.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("creates an open order and formats tokenNumber", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierCanOrder);
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          order_id: "11111111-2222-4333-8444-555555555555",
          token_no: 7,
          token_date: "2026-12-25",
          status: "new",
          version: 1,
          subtotal_paise: 22000,
          discount_paise: 0,
          total_paise: 22000,
          created_at: "2026-12-25T10:00:00Z",
        },
      ],
      error: null,
    });

    const res = await createOrderPost(
      makeJsonRequest("http://localhost:3000/api/orders", {
        customerId: null,
        notes: "Curry cut",
        discountPaise: 0,
        items: [
          {
            productId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
            quantity: 1000,
          },
        ],
      }),
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.order.tokenNo).toBe(7);
    expect(json.order.tokenNumber).toBe("T-7");
  });

  it("maps SQLSTATE 40001 version conflict during order completion to HTTP 409", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierCanOrder);
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "40001",
        message: "Someone changed this order. Reload to see the latest details.",
      },
    });

    const res = await completeOrderPost(
      makeJsonRequest(
        "http://localhost:3000/api/orders/11111111-2222-4333-8444-555555555555/complete",
        {
          expectedVersion: 1,
          customerId: null,
          paymentMode: "cash",
          discountPaise: 0,
          paidPaise: 22000,
        },
      ),
      {
        params: Promise.resolve({
          id: "11111111-2222-4333-8444-555555555555",
        }),
      },
    );

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe("ORDER_VERSION_CONFLICT");
  });

  it("rejects credit completion without a customer", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierCanOrder);

    const res = await completeOrderPost(
      makeJsonRequest(
        "http://localhost:3000/api/orders/11111111-2222-4333-8444-555555555555/complete",
        {
          expectedVersion: 2,
          customerId: null,
          paymentMode: "credit",
          discountPaise: 0,
          paidPaise: 0,
        },
      ),
      {
        params: Promise.resolve({
          id: "11111111-2222-4333-8444-555555555555",
        }),
      },
    );

    expect(res.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

