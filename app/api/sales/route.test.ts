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

import { POST } from "./route";

const cashierNoDiscount: ActiveStaff = {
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
  return new Request("http://localhost:3000/api/sales", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

const prodId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const custId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";

describe("POST /api/sales", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks credit sale without a customer (400)", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierNoDiscount);
    const res = await POST(
      makeRequest({
        customerId: null,
        paymentMode: "credit",
        items: [{ productId: prodId, quantity: 1000 }],
      }),
    );
    expect(res.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("blocks discount without discount permission (403)", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierNoDiscount);
    const res = await POST(
      makeRequest({
        customerId: null,
        paymentMode: "cash",
        discountPaise: 1000,
        items: [{ productId: prodId, quantity: 1000 }],
      }),
    );
    expect(res.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("calls atomic create_sale RPC and returns created receipt summary", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...cashierNoDiscount,
      canDiscount: true,
    });
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          sale_id: "f0000000-0000-4000-8000-000000000099",
          bill_no: 42,
          subtotal_paise: 27500,
          discount_paise: 0,
          total_paise: 27500,
          paid_paise: 0,
          due_paise: 27500,
          created_at: "2026-12-20T11:00:00Z",
          customer_balance_paise: 27500,
        },
      ],
      error: null,
    });

    const res = await POST(
      makeRequest({
        customerId: custId,
        paymentMode: "credit",
        items: [{ productId: prodId, quantity: 1250, options: { variants: ["Skinless"] } }],
      }),
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as { sale?: { billNo?: number } };
    expect(json.sale?.billNo).toBe(42);
    expect(mockRpc).toHaveBeenCalledWith("create_sale", {
      p_customer_id: custId,
      p_payment_mode: "credit",
      p_discount_paise: 0,
      p_paid_paise: 0,
      p_idempotency_key: null,
      p_items: [
        {
          product_id: prodId,
          entry_mode: "weight",
          quantity: 1250,
          options: { variants: ["Skinless"] },
        },
      ],
    });
  });

  it("forwards entry_mode='amount' and amount_paise cleanly to create_sale RPC", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierNoDiscount);
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          sale_id: "f0000000-0000-4000-8000-000000000002",
          bill_no: 43,
          subtotal_paise: 20000,
          discount_paise: 0,
          total_paise: 20000,
          paid_paise: 20000,
          due_paise: 0,
          created_at: "2026-12-20T12:00:00.000Z",
          customer_balance_paise: 0,
        },
      ],
      error: null,
    });

    const res = await POST(
      makeRequest({
        customerId: null,
        paymentMode: "cash",
        items: [
          {
            productId: prodId,
            entryMode: "amount",
            amountPaise: 20000,
            quantity: 909,
          },
        ],
      }),
    );

    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith("create_sale", {
      p_customer_id: null,
      p_payment_mode: "cash",
      p_discount_paise: 0,
      p_paid_paise: 0,
      p_idempotency_key: null,
      p_items: [
        {
          product_id: prodId,
          entry_mode: "amount",
          amount_paise: 20000,
          quantity: 909,
          options: {},
        },
      ],
    });
  });

  it("returns friendly 503 SYSTEM_UPDATE error without schema details on PGRST202 / 42703", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(cashierNoDiscount);
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message:
          "Could not find the function public.create_sale(p_customer_id) in the schema cache",
      },
    });

    const res = await POST(
      makeRequest({
        customerId: null,
        paymentMode: "cash",
        items: [{ productId: prodId, entryMode: "weight", quantity: 1000 }],
      }),
    );

    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("SYSTEM_UPDATE");
    expect(body.error).toBe(
      "System update in progress, please try again in a minute",
    );
    expect(body.error).not.toMatch(/PGRST202|create_sale|schema/i);
  });
});

