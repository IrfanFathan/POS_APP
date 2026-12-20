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

const SALE_ID = "11111111-1111-4111-8111-111111111111";

function makeReq(body: unknown) {
  return new Request(`http://localhost:3000/api/sales/${SALE_ID}/void`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/sales/[id]/void", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-owner",
      storeId: "store-1",
      role: "owner",
      isActive: true,
      canEditPrice: true,
      canVoid: true,
      canDiscount: true,
      canViewReports: true,
    });
  });

  it("blocks cashier without void permission with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-cashier",
      storeId: "store-1",
      role: "cashier",
      isActive: true,
      canEditPrice: false,
      canVoid: false,
      canDiscount: false,
      canViewReports: false,
    });

    const res = await POST(makeReq({ reason: "Wrong item" }), {
      params: Promise.resolve({ id: SALE_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("requires non-empty void reason", async () => {
    const res = await POST(makeReq({ reason: "   " }), {
      params: Promise.resolve({ id: SALE_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("maps 23505 already-voided error to 409", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      rpc: async () => ({ data: null, error: { code: "23505" } }),
    });

    const res = await POST(makeReq({ reason: "Duplicate" }), {
      params: Promise.resolve({ id: SALE_ID }),
    });
    expect(res.status).toBe(409);
  });

  it("voids sale and returns reversed due paise", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      rpc: async () => ({
        data: [
          {
            sale_id: SALE_ID,
            voided_at: "2026-12-20T12:00:00Z",
            voided_by: "staff-owner",
            void_reason: "Customer cancelled",
            reversed_due_paise: 45000,
            customer_balance_paise: 75000,
          },
        ],
        error: null,
      }),
    });

    const res = await POST(makeReq({ reason: "Customer cancelled" }), {
      params: Promise.resolve({ id: SALE_ID }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      reversedDuePaise: number;
      customerBalancePaise: number;
    };
    expect(json.reversedDuePaise).toBe(45000);
    expect(json.customerBalancePaise).toBe(75000);
  });
});

