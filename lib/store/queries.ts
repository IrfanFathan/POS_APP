import type { PricingBasis } from "@/lib/format";
import {
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
} from "@/lib/store/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type StoreDetails = {
  id: string;
  name: string;
  address: string;
  phone: string;
  billFooter: string;
  timezone: string;
  defaultPricingBasis: PricingBasis;
  orderWarnMinutes: number;
  orderUrgentMinutes: number;
  quickWeightsG?: number[];
  quickAmountsPaise?: number[];
  quickCounts?: number[];
};

type StoreDbRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
  bill_footer: string;
  timezone: string;
  default_pricing_basis: PricingBasis;
  order_warn_minutes: number;
  order_urgent_minutes: number;
  quick_weights_g: number[] | null;
  quick_amounts_paise: number[] | null;
  quick_counts: number[] | null;
};

export async function getStoreDetails(storeId: string): Promise<{
  store: StoreDetails | null;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("stores")
    .select(
      "id, name, address, phone, bill_footer, timezone, default_pricing_basis, order_warn_minutes, order_urgent_minutes, quick_weights_g, quick_amounts_paise, quick_counts",
    )
    .eq("id", storeId)
    .maybeSingle();

  if (error) {
    return {
      store: null,
      error: "Could not load store details. Try again.",
    };
  }

  if (!data) {
    return {
      store: null,
      error: "Store details not found.",
    };
  }

  const row = data as StoreDbRow;
  return {
    store: {
      id: row.id,
      name: row.name,
      address: row.address,
      phone: row.phone,
      billFooter: row.bill_footer,
      timezone: row.timezone ?? "Asia/Kolkata",
      defaultPricingBasis: row.default_pricing_basis ?? "final_weight",
      orderWarnMinutes: row.order_warn_minutes ?? 10,
      orderUrgentMinutes: row.order_urgent_minutes ?? 20,
      quickWeightsG: Array.isArray(row.quick_weights_g)
        ? row.quick_weights_g
        : [...STORE_DEFAULT_QUICK_WEIGHTS_G],
      quickAmountsPaise: Array.isArray(row.quick_amounts_paise)
        ? row.quick_amounts_paise
        : [...STORE_DEFAULT_QUICK_AMOUNTS_PAISE],
      quickCounts: Array.isArray(row.quick_counts)
        ? row.quick_counts
        : [...STORE_DEFAULT_QUICK_COUNTS],
    },
    error: null,
  };
}

