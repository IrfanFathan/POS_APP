import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServerSupabaseClientMock } = vi.hoisted(() => ({
  createServerSupabaseClientMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

vi.mock("@/lib/catalog/signed-images", () => ({
  signProductImagePaths: vi.fn().mockResolvedValue(new Map()),
}));

import { getSaleReceiptData, getSellScreenData } from "./queries";

describe("sales queries schema-error handling", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const saleId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    createServerSupabaseClientMock.mockReset();
  });

  it("returns friendly update message on /sell when products or stores lack quick-options columns (42703 / 400)", async () => {
    createServerSupabaseClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "stores") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: null,
                  error: {
                    status: 400,
                    code: "42703",
                    message: "column stores.quick_weights_g does not exist",
                  },
                }),
              }),
            }),
          };
        }
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    order: async () => ({ data: [], error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: async () => ({ data: [], error: null }),
              }),
              order: async () => ({ data: [], error: null }),
            }),
          }),
        };
      },
    });

    const result = await getSellScreenData(storeId);
    expect(result.error).toBe(
      "System update in progress, please try again in a minute",
    );
    expect(result.error).not.toMatch(/quick_weights_g|stores|42703/i);
  });

  it("returns friendly update message on /sell/thank-you/[id] when sale_items lacks entry_mode (42703) or PGRST202", async () => {
    createServerSupabaseClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "sales" || table === "stores") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { id: saleId }, error: null }),
                }),
                maybeSingle: async () => ({ data: { name: "Shop" }, error: null }),
              }),
            }),
          };
        }
        if (table === "sale_items") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: async () => ({
                    data: null,
                    error: {
                      code: "42703",
                      message: "column sale_items.entry_mode does not exist",
                    },
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    });

    const result = await getSaleReceiptData(storeId, saleId);
    expect(result.receipt).toBeNull();
    expect(result.error).toBe(
      "System update in progress, please try again in a minute",
    );
    expect(result.error).not.toMatch(/entry_mode|sale_items|42703/i);
  });
});
