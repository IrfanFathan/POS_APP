import type { PricingBasis } from "@/lib/format";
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
};

export async function getStoreDetails(storeId: string): Promise<{
  store: StoreDetails | null;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("stores")
    .select(
      "id, name, address, phone, bill_footer, timezone, default_pricing_basis, order_warn_minutes, order_urgent_minutes",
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
    },
    error: null,
  };
}

