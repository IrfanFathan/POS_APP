import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mockGetActiveStaffContext = vi.fn();
const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

const VALID_ID = "11111111-1111-4111-8111-111111111111";
const IDEM_KEY = "22222222-2222-4222-8222-222222222222";

function makeRequest(body: unknown) {
  return new Request(
    `http://localhost:3000/api/customers/${VALID_ID}/payments`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify(body),
    },
  );
}

describe("POST /api/customers/[id]/payments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-1",
      storeId: "store-1",
      role: "cashier",
    });
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetActiveStaffContext.mockResolvedValue(null);
    const res = await POST(
      makeRequest({ amountPaise: 50000, paymentMode: "cash" }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(401);
  });

  it("rejects zero payment amount with 400", async () => {
    const res = await POST(
      makeRequest({ amountPaise: 0, paymentMode: "cash" }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(400);
  });

  it("maps 23503 error to generic 404", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      rpc: async () => ({
        data: null,
        error: { code: "23503", message: "Customer not found in store" },
      }),
    });

    const res = await POST(
      makeRequest({ amountPaise: 50000, paymentMode: "upi" }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(404);
  });

  it("records payment and returns updated balance", async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: [
        {
          entry_id: "entry-1",
          amount_paise: 50000,
          payment_mode: "upi",
          note: "GPay",
          created_at: "2026-12-20T10:00:00Z",
          customer_balance_paise: 70000,
          replayed: false,
        },
      ],
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc: rpcSpy });

    const res = await POST(
      makeRequest({
        amountPaise: 50000,
        paymentMode: "upi",
        note: "GPay",
        idempotencyKey: IDEM_KEY,
      }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(201);
    expect(rpcSpy).toHaveBeenCalledWith("record_customer_payment", {
      p_customer_id: VALID_ID,
      p_amount_paise: 50000,
      p_payment_mode: "upi",
      p_note: "GPay",
      p_idempotency_key: IDEM_KEY,
    });
    const json = (await res.json()) as {
      customerBalancePaise: number;
      replayed: boolean;
    };
    expect(json.customerBalancePaise).toBe(70000);
    expect(json.replayed).toBe(false);
  });

  it("returns 200 when idempotent retry replays an existing payment", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      rpc: async () => ({
        data: [
          {
            entry_id: "entry-1",
            amount_paise: 50000,
            payment_mode: "upi",
            note: "GPay",
            created_at: "2026-12-20T10:00:00Z",
            customer_balance_paise: 70000,
            replayed: true,
          },
        ],
        error: null,
      }),
    });

    const res = await POST(
      makeRequest({
        amountPaise: 50000,
        paymentMode: "upi",
        idempotencyKey: IDEM_KEY,
      }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(200);
  });
});

