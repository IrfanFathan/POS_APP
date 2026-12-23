import { beforeEach, describe, expect, test, vi } from "vitest";

const { createServerSupabaseClientMock, selectSpies } = vi.hoisted(() => ({
  createServerSupabaseClientMock: vi.fn(),
  selectSpies: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import { getCustomerDetail } from "./queries";

describe("getCustomerDetail", () => {
  beforeEach(() => {
    selectSpies.length = 0;
    createServerSupabaseClientMock.mockReset();
  });

  test("uses explicit ledger_entries_store_sale_fkey embed so PostgREST does not return PGRST201", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const customerId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
    const saleId = "99000000-0000-4000-8000-000000000001";

    createServerSupabaseClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "customers") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: customerId,
                      name: "Rahim Hotel",
                      phone: "9847111001",
                      notes: "",
                      is_active: true,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }

        if (table === "ledger_entries") {
          return {
            select: (columns: string) => {
              selectSpies.push(columns);
              const usesExplicitSalesFk = columns.includes(
                "sales!ledger_entries_store_sale_fkey(",
              );

              return {
                eq: () => ({
                  eq: () => ({
                    order: () => ({
                      order: () => ({
                        limit: async () =>
                          usesExplicitSalesFk
                            ? {
                                data: [
                                  {
                                    id: "10000000-0000-4000-8000-000000000001",
                                    entry_type: "debit",
                                    amount_paise: 158950,
                                    payment_mode: null,
                                    note: "",
                                    created_at: "2026-12-23T04:10:00Z",
                                    sale_id: saleId,
                                    staff: { name: "Arun" },
                                    sales: {
                                      total_paise: 158950,
                                      paid_paise: 0,
                                      due_paise: 158950,
                                      voided_at: null,
                                    },
                                  },
                                ],
                                error: null,
                              }
                            : {
                                data: null,
                                error: {
                                  code: "PGRST201",
                                  message:
                                    "Could not embed because more than one relationship was found for 'ledger_entries' and 'sales'",
                                },
                              },
                      }),
                    }),
                  }),
                }),
              };
            },
          };
        }

        if (table === "stores") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { name: "Malabar Poultry" },
                  error: null,
                }),
              }),
            }),
          };
        }

        if (table === "sales") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  is: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({
                          data: { id: saleId },
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }

        throw new Error(`Unexpected table: ${table}`);
      },
      rpc: async (fn: string) => {
        if (fn === "get_customer_balance") {
          return { data: 158950, error: null };
        }
        if (fn === "get_customer_ledger_summary") {
          return {
            data: [
              {
                total_entries: 1,
                debit_sum: 158950,
                payment_sum: 0,
                reversal_sum: 0,
                computed_balance_paise: 158950,
              },
            ],
            error: null,
          };
        }
        throw new Error(`Unexpected RPC: ${fn}`);
      },
    });

    const result = await getCustomerDetail(storeId, customerId);

    expect(selectSpies[0]).toContain("sales!ledger_entries_store_sale_fkey(");
    expect(result.error).toBeNull();
    expect(result.notFound).toBe(false);
    expect(result.customer?.name).toBe("Rahim Hotel");
    expect(result.balancePaise).toBe(158950);
    expect(result.hasLastOrder).toBe(true);
    expect(result.lastOrderSaleId).toBe(saleId);
    expect(result.timeline).toHaveLength(1);
    expect(result.timeline[0]).toMatchObject({
      saleId,
      staffName: "Arun",
      saleTotalPaise: 158950,
      saleDuePaise: 158950,
      saleVoided: false,
    });
  });
});
