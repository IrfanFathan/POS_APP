import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";

const mockGetActiveStaffContext = vi.fn();
const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

const VALID_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(body: unknown, origin = "http://localhost:3000") {
  return new Request(`http://localhost:3000/api/customers/${VALID_ID}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin,
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/customers/[id]", () => {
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
    const res = await PATCH(makeRequest({ name: "Test" }), {
      params: Promise.resolve({ id: VALID_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects invalid UUID with 400", async () => {
    const res = await PATCH(makeRequest({ name: "Test" }), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 409 on duplicate phone violation", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: async () => ({
                    data: null,
                    error: { code: "23505" },
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const res = await PATCH(
      makeRequest({ name: "Rahim Hotel", phone: "9847012345", notes: "" }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(409);
  });

  it("updates customer scoped to actor store", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: VALID_ID,
                      name: "Rahim Hotel",
                      phone: "9847012345",
                      notes: "Morning",
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const res = await PATCH(
      makeRequest({
        name: "Rahim Hotel",
        phone: "+91 98470 12345",
        notes: "Morning",
      }),
      { params: Promise.resolve({ id: VALID_ID }) },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      customer: { name: string; phone: string };
    };
    expect(json.customer.name).toBe("Rahim Hotel");
    expect(json.customer.phone).toBe("9847012345");
  });
});

