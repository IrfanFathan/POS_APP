import type { ProductUnit } from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  recomputeBalanceFromLedger,
  type LedgerEntryType,
  type PaymentRecordMode,
} from "./validation";

export type CustomerListItem = {
  id: string;
  name: string;
  phone: string | null;
  notes: string;
  balancePaise: number;
};

export type CustomersListData = {
  customers: CustomerListItem[];
  totalDuePaise: number;
  dueCustomerCount: number;
  error: string | null;
};

export type LedgerTimelineEntry = {
  id: string;
  entryType: LedgerEntryType;
  amountPaise: number;
  paymentMode: PaymentRecordMode | null;
  note: string;
  createdAt: string;
  staffName: string;
  saleId: string | null;
  saleTotalPaise: number | null;
  salePaidPaise: number | null;
  saleDuePaise: number | null;
  saleVoided: boolean;
  runningBalancePaise: number;
};

export type CustomerDetailData = {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    notes: string;
    isActive: boolean;
  } | null;
  storeName: string;
  balancePaise: number;
  recomputedBalancePaise: number;
  balanceMismatch: boolean;
  hasLastOrder: boolean;
  lastOrderSaleId: string | null;
  timeline: LedgerTimelineEntry[];
  notFound: boolean;
  error: string | null;
};

export type RepeatOrderItem = {
  productId: string;
  productName: string;
  unit: ProductUnit;
  quantity: number;
  oldPricePaise: number;
  currentPricePaise: number;
  variants: string[];
  availableVariants: string[];
  imageUrl: string | null;
  priceChanged: boolean;
};

export type RepeatOrderSkippedItem = {
  productName: string;
  reason: "inactive" | "unit_changed";
};

export type RepeatOrderPayload = {
  saleId: string;
  customerId: string;
  items: RepeatOrderItem[];
  skippedItems: RepeatOrderSkippedItem[];
};

type CustomerDbRow = {
  id: string;
  name: string;
  phone: string | null;
  notes: string;
  is_active: boolean;
};

type BalanceDbRow = {
  customer_id: string;
  balance_paise: number | string;
};

type LedgerDbRow = {
  id: string;
  entry_type: LedgerEntryType;
  amount_paise: number;
  payment_mode: PaymentRecordMode | null;
  note: string;
  created_at: string;
  sale_id: string | null;
  staff: { name: string } | Array<{ name: string }> | null;
  sales:
    | {
        total_paise: number;
        paid_paise: number;
        due_paise: number;
        voided_at: string | null;
      }
    | Array<{
        total_paise: number;
        paid_paise: number;
        due_paise: number;
        voided_at: string | null;
      }>
    | null;
};

export async function getStoreCustomersList(
  storeId: string,
): Promise<CustomersListData> {
  const supabase = await createServerSupabaseClient();

  const [custResult, balResult] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, notes, is_active")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("customer_balances")
      .select("customer_id, balance_paise")
      .eq("store_id", storeId),
  ]);

  if (custResult.error || balResult.error) {
    return {
      customers: [],
      totalDuePaise: 0,
      dueCustomerCount: 0,
      error: "Could not load customers. Check your internet and try again.",
    };
  }

  const balanceMap = new Map<string, number>();
  for (const row of (balResult.data ?? []) as BalanceDbRow[]) {
    balanceMap.set(row.customer_id, Number(row.balance_paise) || 0);
  }

  const customers: CustomerListItem[] = (
    (custResult.data ?? []) as CustomerDbRow[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes ?? "",
    balancePaise: balanceMap.get(row.id) ?? 0,
  }));

  // Highest due first, then alphabetical by name
  customers.sort((a, b) => {
    if (b.balancePaise !== a.balancePaise) {
      return b.balancePaise - a.balancePaise;
    }
    return a.name.localeCompare(b.name, "en-IN");
  });

  let totalDuePaise = 0;
  let dueCustomerCount = 0;
  for (const c of customers) {
    if (c.balancePaise > 0) {
      totalDuePaise += c.balancePaise;
      dueCustomerCount += 1;
    }
  }

  return {
    customers,
    totalDuePaise,
    dueCustomerCount,
    error: null,
  };
}

export async function getCustomerDetail(
  storeId: string,
  customerId: string,
): Promise<CustomerDetailData> {
  const supabase = await createServerSupabaseClient();

  const [
    custResult,
    ledgerResult,
    rpcBalResult,
    storeResult,
    lastSaleResult,
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, notes, is_active")
      .eq("store_id", storeId)
      .eq("id", customerId)
      .maybeSingle(),
    supabase
      .from("ledger_entries")
      .select(
        "id, entry_type, amount_paise, payment_mode, note, created_at, sale_id, staff(name), sales(total_paise, paid_paise, due_paise, voided_at)",
      )
      .eq("store_id", storeId)
      .eq("customer_id", customerId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase.rpc("get_customer_balance", { p_customer_id: customerId }),
    supabase.from("stores").select("name").eq("id", storeId).maybeSingle(),
    supabase
      .from("sales")
      .select("id")
      .eq("store_id", storeId)
      .eq("customer_id", customerId)
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (
    custResult.error ||
    ledgerResult.error ||
    rpcBalResult.error ||
    storeResult.error ||
    lastSaleResult.error
  ) {
    return {
      customer: null,
      storeName: "Chicken Shop POS",
      balancePaise: 0,
      recomputedBalancePaise: 0,
      balanceMismatch: false,
      hasLastOrder: false,
      lastOrderSaleId: null,
      timeline: [],
      notFound: false,
      error: "Could not load customer account. Check your connection and try again.",
    };
  }

  if (!custResult.data) {
    return {
      customer: null,
      storeName: "Chicken Shop POS",
      balancePaise: 0,
      recomputedBalancePaise: 0,
      balanceMismatch: false,
      hasLastOrder: false,
      lastOrderSaleId: null,
      timeline: [],
      notFound: true,
      error: null,
    };
  }

  const cust = custResult.data as CustomerDbRow;
  const rows = (ledgerResult.data ?? []) as LedgerDbRow[];

  // Walk oldest -> newest to compute exact running balance per entry
  let running = 0;
  const timelineAsc: LedgerTimelineEntry[] = rows.map((row) => {
    if (row.entry_type === "debit") {
      running += row.amount_paise;
    } else {
      running -= row.amount_paise;
    }
    const staffObj = Array.isArray(row.staff) ? row.staff[0] : row.staff;
    const saleObj = Array.isArray(row.sales) ? row.sales[0] : row.sales;
    return {
      id: row.id,
      entryType: row.entry_type,
      amountPaise: row.amount_paise,
      paymentMode: row.payment_mode,
      note: row.note ?? "",
      createdAt: row.created_at,
      staffName: staffObj?.name ?? "Staff",
      saleId: row.sale_id,
      saleTotalPaise: saleObj ? saleObj.total_paise : null,
      salePaidPaise: saleObj ? saleObj.paid_paise : null,
      saleDuePaise: saleObj ? saleObj.due_paise : null,
      saleVoided: Boolean(saleObj?.voided_at),
      runningBalancePaise: running,
    };
  });

  const recomputedBalancePaise = recomputeBalanceFromLedger(
    rows.map((r) => ({ entryType: r.entry_type, amountPaise: r.amount_paise })),
  );
  const rpcBalancePaise = Number(rpcBalResult.data ?? 0);
  const balanceMismatch =
    !Number.isFinite(rpcBalancePaise) ||
    rpcBalancePaise !== recomputedBalancePaise;

  const storeRow = storeResult.data as { name: string } | null;
  const lastSale = lastSaleResult.data as { id: string } | null;

  return {
    customer: {
      id: cust.id,
      name: cust.name,
      phone: cust.phone,
      notes: cust.notes ?? "",
      isActive: cust.is_active,
    },
    storeName: storeRow?.name ?? "Chicken Shop POS",
    balancePaise: balanceMismatch ? recomputedBalancePaise : rpcBalancePaise,
    recomputedBalancePaise,
    balanceMismatch,
    hasLastOrder: Boolean(lastSale),
    lastOrderSaleId: lastSale?.id ?? null,
    timeline: timelineAsc.reverse(),
    notFound: false,
    error: null,
  };
}

export async function getRepeatOrderForSell(
  storeId: string,
  saleId: string,
  customerId: string,
  currentProducts: Array<{
    id: string;
    name: string;
    unit: ProductUnit;
    pricePaise: number;
    variants: string[];
    imageUrl: string | null;
  }>,
): Promise<RepeatOrderPayload | null> {
  const supabase = await createServerSupabaseClient();

  const [saleResult, itemsResult] = await Promise.all([
    supabase
      .from("sales")
      .select("id, customer_id, voided_at")
      .eq("store_id", storeId)
      .eq("id", saleId)
      .eq("customer_id", customerId)
      .is("voided_at", null)
      .maybeSingle(),
    supabase
      .from("sale_items")
      .select("product_id, product_name, unit, unit_price_paise, quantity, options")
      .eq("store_id", storeId)
      .eq("sale_id", saleId)
      .order("created_at", { ascending: true }),
  ]);

  if (
    saleResult.error ||
    itemsResult.error ||
    !saleResult.data ||
    !itemsResult.data
  ) {
    return null;
  }

  type SaleItemRow = {
    product_id: string;
    product_name: string;
    unit: ProductUnit;
    unit_price_paise: number;
    quantity: number;
    options: unknown;
  };

  const productMap = new Map(currentProducts.map((p) => [p.id, p]));
  const items: RepeatOrderItem[] = [];
  const skippedItems: RepeatOrderSkippedItem[] = [];

  for (const row of itemsResult.data as SaleItemRow[]) {
    const live = productMap.get(row.product_id);
    if (!live) {
      skippedItems.push({
        productName: row.product_name,
        reason: "inactive",
      });
      continue;
    }
    if (live.unit !== row.unit) {
      skippedItems.push({
        productName: live.name,
        reason: "unit_changed",
      });
      continue;
    }

    const opt =
      row.options && typeof row.options === "object"
        ? (row.options as { variants?: unknown })
        : {};
    const variants = Array.isArray(opt.variants)
      ? opt.variants.filter((v): v is string => typeof v === "string")
      : [];

    items.push({
      productId: live.id,
      productName: live.name,
      unit: live.unit,
      quantity: row.quantity,
      oldPricePaise: row.unit_price_paise,
      currentPricePaise: live.pricePaise,
      variants,
      availableVariants: live.variants,
      imageUrl: live.imageUrl,
      priceChanged: live.pricePaise !== row.unit_price_paise,
    });
  }

  return {
    saleId,
    customerId,
    items,
    skippedItems,
  };
}

