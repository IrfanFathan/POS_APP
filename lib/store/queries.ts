import { createServerSupabaseClient } from "@/lib/supabase/server";

export type StoreDetails = {
  id: string;
  name: string;
  address: string;
  phone: string;
  billFooter: string;
};

type StoreDbRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
  bill_footer: string;
};

export async function getStoreDetails(storeId: string): Promise<{
  store: StoreDetails | null;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("stores")
    .select("id, name, address, phone, bill_footer")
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
    },
    error: null,
  };
}

