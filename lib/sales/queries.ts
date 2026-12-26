import { signProductImagePaths } from "@/lib/catalog/signed-images";
import { formatBillNumber, type ProductUnit } from "@/lib/format";
import {
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
} from "@/lib/store/validation";
import { selectSchemaOrFallbackError } from "@/lib/supabase/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PaymentMode } from "./validation";

export type SellCategory = {
  id: string;
  name: string;
  sortOrder: number;
};

export type SellProduct = {
  id: string;
  categoryId: string;
  name: string;
  unit: ProductUnit;
  pricePaise: number;
  variants: string[];
  imageUrl: string | null;
  quickWeightsG?: number[];
  quickAmountsPaise?: number[];
  quickCounts?: number[];
};

export type SellCustomer = {
  id: string;
  name: string;
  phone: string | null;
  balancePaise: number;
};

export type SaleReceiptItem = {
  id: string;
  productName: string;
  unit: ProductUnit;
  unitPricePaise: number;
  entryMode?: "weight" | "amount";
  quantity: number;
  lineTotalPaise: number;
  options: { variants?: string[]; actual_weight_g?: number };
};

export type SaleReceipt = {
  id: string;
  billNo: number;
  billNumber: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  billHeader?: string;
  billFooter: string;
  whatsappTemplate: string;
  staffName: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerBalancePaise: number | null;
  paymentMode: PaymentMode;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  createdAt: string;
  items: SaleReceiptItem[];
};

type CategoryDbRow = {
  id: string;
  name: string;
  sort_order: number;
};

type ProductDbRow = {
  id: string;
  category_id: string;
  name: string;
  unit: ProductUnit;
  price_paise: number;
  variants: unknown;
  image_path: string | null;
  use_store_quick_defaults?: boolean | null;
  quick_weights_g?: number[] | null;
  quick_amounts_paise?: number[] | null;
  quick_counts?: number[] | null;
};

type CustomerDbRow = {
  id: string;
  name: string;
  phone: string | null;
};

type BalanceDbRow = {
  customer_id: string;
  balance_paise: number;
};

export async function getSellScreenData(storeId: string): Promise<{
  categories: SellCategory[];
  products: SellProduct[];
  customers: SellCustomer[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [catResult, prodResult, custResult, balResult, storeResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, sort_order")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select(
        "id, category_id, name, unit, price_paise, variants, image_path, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
      )
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("customers")
      .select("id, name, phone")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("customer_balances")
      .select("customer_id, balance_paise")
      .eq("store_id", storeId),
    supabase
      .from("stores")
      .select("quick_weights_g, quick_amounts_paise, quick_counts")
      .eq("id", storeId)
      .maybeSingle(),
  ]);

  if (
    catResult.error ||
    prodResult.error ||
    custResult.error ||
    balResult.error ||
    storeResult.error
  ) {
    return {
      categories: [],
      products: [],
      customers: [],
      error: selectSchemaOrFallbackError(
        [
          catResult.error,
          prodResult.error,
          custResult.error,
          balResult.error,
          storeResult.error,
        ],
        "Could not load sale screen. Check your connection and try again.",
      ),
    };
  }

  const catRows = (catResult.data ?? []) as CategoryDbRow[];
  const activeCatIds = new Set(catRows.map((cat) => cat.id));
  const prodRows = ((prodResult.data ?? []) as ProductDbRow[]).filter((prod) =>
    activeCatIds.has(prod.category_id),
  );

  const signedUrls = await signProductImagePaths(
    supabase,
    storeId,
    prodRows.map((prod) => prod.image_path),
  );

  const balanceMap = new Map<string, number>();
  for (const row of (balResult.data ?? []) as BalanceDbRow[]) {
    balanceMap.set(row.customer_id, Number(row.balance_paise) || 0);
  }

  const storeDefaultsRow = storeResult.data as {
    quick_weights_g?: number[] | null;
    quick_amounts_paise?: number[] | null;
    quick_counts?: number[] | null;
  } | null;
  const storeQuickWeights = Array.isArray(storeDefaultsRow?.quick_weights_g)
    ? storeDefaultsRow.quick_weights_g
    : [...STORE_DEFAULT_QUICK_WEIGHTS_G];
  const storeQuickAmounts = Array.isArray(storeDefaultsRow?.quick_amounts_paise)
    ? storeDefaultsRow.quick_amounts_paise
    : [...STORE_DEFAULT_QUICK_AMOUNTS_PAISE];
  const storeQuickCounts = Array.isArray(storeDefaultsRow?.quick_counts)
    ? storeDefaultsRow.quick_counts
    : [...STORE_DEFAULT_QUICK_COUNTS];

  return {
    categories: catRows.map((cat) => ({
      id: cat.id,
      name: cat.name,
      sortOrder: cat.sort_order,
    })),
    products: prodRows.map((prod) => {
      const useStoreDefaults = prod.use_store_quick_defaults !== false;
      return {
        id: prod.id,
        categoryId: prod.category_id,
        name: prod.name,
        unit: prod.unit,
        pricePaise: prod.price_paise,
        variants: Array.isArray(prod.variants)
          ? prod.variants.filter((v): v is string => typeof v === "string")
          : [],
        imageUrl: prod.image_path
          ? (signedUrls.get(prod.image_path) ?? null)
          : null,
        quickWeightsG: useStoreDefaults
          ? storeQuickWeights
          : (prod.quick_weights_g ?? storeQuickWeights),
        quickAmountsPaise: useStoreDefaults
          ? storeQuickAmounts
          : (prod.quick_amounts_paise ?? storeQuickAmounts),
        quickCounts: useStoreDefaults
          ? storeQuickCounts
          : (prod.quick_counts ?? storeQuickCounts),
      };
    }),
    customers: ((custResult.data ?? []) as CustomerDbRow[]).map((cust) => ({
      id: cust.id,
      name: cust.name,
      phone: cust.phone,
      balancePaise: balanceMap.get(cust.id) ?? 0,
    })),
    error: null,
  };
}

export async function getSaleReceiptData(
  storeId: string,
  saleId: string,
): Promise<{
  receipt: SaleReceipt | null;
  notFound: boolean;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [saleResult, itemsResult, storeResult] = await Promise.all([
    supabase
      .from("sales")
      .select(
        "id, bill_no, customer_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, created_at, staff!sales_store_staff_fkey(name), customers(name, phone)",
      )
      .eq("store_id", storeId)
      .eq("id", saleId)
      .maybeSingle(),
    supabase
      .from("sale_items")
      .select(
        "id, product_name, unit, unit_price_paise, entry_mode, quantity, line_total_paise, options",
      )
      .eq("store_id", storeId)
      .eq("sale_id", saleId)
      .order("created_at", { ascending: true }),
    supabase
      .from("stores")
      .select("name, address, phone, bill_header, bill_footer, whatsapp_template")
      .eq("id", storeId)
      .maybeSingle(),
  ]);

  if (saleResult.error || itemsResult.error || storeResult.error) {
    return {
      receipt: null,
      notFound: false,
      error: selectSchemaOrFallbackError(
        [saleResult.error, itemsResult.error, storeResult.error],
        "Could not sync receipt. Check your internet and try again.",
      ),
    };
  }

  if (!saleResult.data) {
    return {
      receipt: null,
      notFound: true,
      error: null,
    };
  }

  type SaleDbRow = {
    id: string;
    bill_no: number;
    customer_id: string | null;
    payment_mode: PaymentMode;
    subtotal_paise: number;
    discount_paise: number;
    total_paise: number;
    paid_paise: number;
    due_paise: number;
    created_at: string;
    staff: { name: string } | Array<{ name: string }> | null;
    customers:
      | { name: string; phone: string | null }
      | Array<{ name: string; phone: string | null }>
      | null;
  };

  type ItemDbRow = {
    id: string;
    product_name: string;
    unit: ProductUnit;
    unit_price_paise: number;
    entry_mode?: "weight" | "amount";
    quantity: number;
    line_total_paise: number;
    options: unknown;
  };

  const sale = saleResult.data as SaleDbRow;
  const staffObj = Array.isArray(sale.staff) ? sale.staff[0] : sale.staff;
  const custObj = Array.isArray(sale.customers)
    ? sale.customers[0]
    : sale.customers;

  let customerBalancePaise: number | null = 0;
  if (sale.customer_id) {
    const { data: balData, error: balErr } = await supabase.rpc(
      "get_customer_balance",
      { p_customer_id: sale.customer_id },
    );
    if (balErr || typeof balData !== "number") {
      customerBalancePaise = null;
    } else {
      customerBalancePaise = balData;
    }
  }

  const storeRow = storeResult.data as
    | {
        name: string;
        address: string;
        phone: string;
        bill_header: string;
        bill_footer: string;
        whatsapp_template: string;
      }
    | null;

  return {
    receipt: {
      id: sale.id,
      billNo: sale.bill_no,
      billNumber: formatBillNumber(sale.bill_no),
      storeName: storeRow?.name ?? "Chicken Shop POS",
      storeAddress: storeRow?.address ?? "",
      storePhone: storeRow?.phone ?? "",
      billHeader: storeRow?.bill_header ?? "",
      billFooter: storeRow?.bill_footer ?? "",
      whatsappTemplate: storeRow?.whatsapp_template ?? "",
      staffName: staffObj?.name ?? "Staff",
      customerId: sale.customer_id,
      customerName: custObj?.name ?? "Walk-in",
      customerPhone: custObj?.phone ?? null,
      customerBalancePaise,
      paymentMode: sale.payment_mode,
      subtotalPaise: sale.subtotal_paise,
      discountPaise: sale.discount_paise,
      totalPaise: sale.total_paise,
      paidPaise: sale.paid_paise,
      duePaise: sale.due_paise,
      createdAt: sale.created_at,
      items: ((itemsResult.data ?? []) as ItemDbRow[]).map((item) => {
        const opt =
          item.options && typeof item.options === "object"
            ? (item.options as { variants?: unknown; actual_weight_g?: unknown })
            : {};
        return {
          id: item.id,
          productName: item.product_name,
          unit: item.unit,
          unitPricePaise: item.unit_price_paise,
          entryMode: item.entry_mode === "amount" ? "amount" : "weight",
          quantity: item.quantity,
          lineTotalPaise: item.line_total_paise,
          options: {
            variants: Array.isArray(opt.variants)
              ? opt.variants.filter((v): v is string => typeof v === "string")
              : undefined,
            actual_weight_g:
              typeof opt.actual_weight_g === "number" &&
              Number.isSafeInteger(opt.actual_weight_g) &&
              opt.actual_weight_g > 0
                ? opt.actual_weight_g
                : undefined,
          },
        };
      }),
    },
    notFound: false,
    error: null,
  };
}

