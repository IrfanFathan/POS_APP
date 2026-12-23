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
                                      bill_no: 42,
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
            select: (columns: string) => {
              selectSpies.push(`stores:${columns}`);
              return {
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      name: "Malabar Poultry",
                      whatsapp_reminder_template:
                        "Hi {customer}, pay {due} to {store}",
                      bill_footer: "Fresh daily!",
                    },
                    error: null,
                  }),
                }),
              };
            },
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
    expect(
      selectSpies.some(
        (s) =>
          s.startsWith("stores:") &&
          s.includes("whatsapp_reminder_template") &&
          s.includes("bill_footer"),
      ),
    ).toBe(true);
    expect(result).toMatchObject({
      whatsappReminderTemplate: "Hi {customer}, pay {due} to {store}",
      billFooter: "Fresh daily!",
    });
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

  test("fails closed when ledger_entries query returns an error and handles mixed payment + debit entries", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const customerId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
    let returnLedgerError = true;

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
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    order: () => ({
                      limit: async () =>
                        returnLedgerError
                          ? {
                              data: null,
                              error: { code: "500", message: "db error" },
                            }
                          : {
                              data: [
                                {
                                  id: "entry-payment",
                                  entry_type: "payment",
                                  amount_paise: 50000,
                                  payment_mode: "upi",
                                  note: "GPay",
                                  created_at: "2026-12-23T05:00:00Z",
                                  sale_id: null,
                                  staff: { name: "Rafi" },
                                  sales: null,
                                },
                                {
                                  id: "entry-debit",
                                  entry_type: "debit",
                                  amount_paise: 158950,
                                  payment_mode: null,
                                  note: "",
                                  created_at: "2026-12-23T04:10:00Z",
                                  sale_id: "sale-1",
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
                            },
                    }),
                  }),
                }),
              }),
            }),
          };
        }

        if (table === "stores") {
          return {
            select: (columns: string) => {
              selectSpies.push(`stores:${columns}`);
              return {
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      name: "Malabar Poultry",
                      whatsapp_reminder_template:
                        "Hi {customer}, pay {due} to {store}",
                      bill_footer: "Fresh daily!",
                    },
                    error: null,
                  }),
                }),
              };
            },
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
                          data: { id: "sale-1" },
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
          return { data: 108950, error: null };
        }
        if (fn === "get_customer_ledger_summary") {
          return {
            data: [
              {
                total_entries: 2,
                debit_sum: 158950,
                payment_sum: 50000,
                reversal_sum: 0,
                computed_balance_paise: 108950,
              },
            ],
            error: null,
          };
        }
        throw new Error(`Unexpected RPC: ${fn}`);
      },
    });

    const errResult = await getCustomerDetail(storeId, customerId);
    expect(errResult.customer).toBeNull();
    expect(errResult.error).toMatch(/Could not load customer account/i);

    returnLedgerError = false;
    const mixedResult = await getCustomerDetail(storeId, customerId);
    expect(mixedResult.error).toBeNull();
    expect(mixedResult.balancePaise).toBe(108950);
    expect(mixedResult.timeline[0]).toMatchObject({
      id: "entry-payment",
      entryType: "payment",
      paymentMode: "upi",
      saleId: null,
      saleTotalPaise: null,
      saleDuePaise: null,
      runningBalancePaise: 108950,
    });
    expect(mixedResult.timeline[1]).toMatchObject({
      id: "entry-debit",
      entryType: "debit",
      saleId: "sale-1",
      runningBalancePaise: 158950,
    });
  });
});

