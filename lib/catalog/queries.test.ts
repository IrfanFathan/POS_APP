import { beforeEach, describe, expect, test, vi } from "vitest";

const { createServerSupabaseClientMock } = vi.hoisted(() => ({
  createServerSupabaseClientMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import { getProductPriceHistory, getStoreCatalog } from "./queries";

type MockHistoryRow = {
  id: string;
  old_price_paise: number | null;
  new_price_paise: number;
  created_at: string;
  staff: { name: string; role: string } | null;
};

function setupSupabaseMock({
  product,
  historyRows,
  productError = null,
  historyError = null,
}: {
  product: { id: string; name: string; unit: "kg" | "piece" | "pack"; price_paise: number } | null;
  historyRows: MockHistoryRow[];
  productError?: { message: string } | null;
  historyError?: { message: string } | null;
}) {
  createServerSupabaseClientMock.mockResolvedValue({
    from: (table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: product,
                  error: productError,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "price_history") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: historyRows,
                    error: historyError,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  });
}

describe("getProductPriceHistory", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const productId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

  beforeEach(() => {
    createServerSupabaseClientMock.mockReset();
  });

  test("marks newest change matching current price as isCurrent even when Initial price has a later timestamp", async () => {
    setupSupabaseMock({
      product: {
        id: productId,
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 22000,
      },
      historyRows: [
        // Seeded Initial price with later timestamp (simulating seed + backdated audit-data)
        {
          id: "hist-initial",
          old_price_paise: null,
          new_price_paise: 22000,
          created_at: "2026-12-24T12:00:00Z",
          staff: null,
        },
        {
          id: "hist-latest-change",
          old_price_paise: 21000,
          new_price_paise: 22000,
          created_at: "2026-12-21T12:00:00Z",
          staff: { name: "Rafi", role: "manager" },
        },
        {
          id: "hist-older-change",
          old_price_paise: 20000,
          new_price_paise: 21000,
          created_at: "2026-12-14T12:00:00Z",
          staff: { name: "Ameen", role: "owner" },
        },
      ],
    });

    const result = await getProductPriceHistory(storeId, productId);

    expect(result.error).toBeNull();
    expect(result.notFound).toBe(false);
    expect(result.product?.pricePaise).toBe(22000);
    expect(result.entries.map((e) => e.id)).toEqual([
      "hist-latest-change",
      "hist-older-change",
      "hist-initial",
    ]);
    expect(result.entries.map((e) => e.isCurrent)).toEqual([true, false, false]);
  });

  test("breaks equal timestamps in favor of actual price change over Initial price", async () => {
    setupSupabaseMock({
      product: {
        id: productId,
        name: "Broiler Chicken",
        unit: "kg",
        price_paise: 24000,
      },
      historyRows: [
        {
          id: "hist-initial",
          old_price_paise: null,
          new_price_paise: 22000,
          created_at: "2026-12-24T12:00:00Z",
          staff: { name: "Ameen", role: "owner" },
        },
        {
          id: "hist-change",
          old_price_paise: 22000,
          new_price_paise: 24000,
          created_at: "2026-12-24T12:00:00Z",
          staff: { name: "Ameen", role: "owner" },
        },
      ],
    });

    const result = await getProductPriceHistory(storeId, productId);

    expect(result.entries.map((e) => e.id)).toEqual([
      "hist-change",
      "hist-initial",
    ]);
    expect(result.entries[0]?.isCurrent).toBe(true);
    expect(result.entries[1]?.isCurrent).toBe(false);
  });

  test("marks Initial price as current when it is the only entry matching product price", async () => {
    setupSupabaseMock({
      product: {
        id: productId,
        name: "Eggs",
        unit: "piece",
        price_paise: 700,
      },
      historyRows: [
        {
          id: "hist-initial",
          old_price_paise: null,
          new_price_paise: 700,
          created_at: "2026-12-24T10:00:00Z",
          staff: { name: "Ameen", role: "owner" },
        },
      ],
    });

    const result = await getProductPriceHistory(storeId, productId);

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.isCurrent).toBe(true);
  });

  test("returns error or notFound cleanly", async () => {
    setupSupabaseMock({
      product: null,
      historyRows: [],
      historyError: { message: "boom" },
    });
    const errRes = await getProductPriceHistory(storeId, productId);
    expect(errRes.error).toBe("Could not load price history. Try again.");

    setupSupabaseMock({
      product: null,
      historyRows: [],
    });
    const nfRes = await getProductPriceHistory(storeId, productId);
    expect(nfRes.notFound).toBe(true);
    expect(nfRes.error).toBeNull();
  });

  test("getStoreCatalog returns friendly system update message without schema details on 42703 / PGRST202", async () => {
    createServerSupabaseClientMock.mockResolvedValue({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            order: () =>
              table === "categories"
                ? {
                    order: async () => ({ data: [], error: null }),
                  }
                : Promise.resolve({
                    data: null,
                    error: {
                      code: "42703",
                      message: "column products.use_store_quick_defaults does not exist",
                    },
                  }),
          }),
        }),
      }),
    });

    const result = await getStoreCatalog(storeId);
    expect(result.error).toBe(
      "System update in progress, please try again in a minute",
    );
    expect(result.error).not.toMatch(/42703|PGRST|use_store_quick_defaults|column/i);
  });
});
