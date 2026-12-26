import {
  deriveGramsFromAmountPaise,
  MIN_AMOUNT_ENTRY_PAISE,
  type ProductUnit,
} from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  recomputeBalanceFromLedger,
  sortAndSummarizeCustomers,
  type LedgerEntryType,
  type PaymentRecordMode,
} from "./validation";

const TIMELINE_LIMIT = 200;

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
  saleBillNo: number | null;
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
  whatsappReminderTemplate: string;
  billFooter: string;
  serverNowIso: string;
  balancePaise: number;
  recomputedBalancePaise: number;
  balanceMismatch: boolean;
  timelineTruncated: boolean;
  totalEntriesCount: number;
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
  entryMode?: "weight" | "amount";
  amountPaise?: number;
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
  customerFound: boolean;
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

type LedgerSummaryRow = {
  total_entries: number | string;
  debit_sum: number | string;
  payment_sum: number | string;
  reversal_sum: number | string;
  computed_balance_paise: number | string;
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
        bill_no: number | null;
        total_paise: number;
        paid_paise: number;
        due_paise: number;
        voided_at: string | null;
      }
    | Array<{
        bill_no: number | null;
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

  const mapped: CustomerListItem[] = (
    (custResult.data ?? []) as CustomerDbRow[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes ?? "",
    balancePaise: balanceMap.get(row.id) ?? 0,
  }));

  const { sorted, totalDuePaise, dueCustomerCount } =
    sortAndSummarizeCustomers(mapped);

  return {
    customers: sorted,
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
  const serverNowIso = new Date().toISOString();

  // Verify customer ownership within actor's store FIRST to prevent cross-store RPC probing
  const { data: custData, error: custError } = await supabase
    .from("customers")
    .select("id, name, phone, notes, is_active")
    .eq("store_id", storeId)
    .eq("id", customerId)
    .maybeSingle();

  if (custError) {
    return {
      customer: null,
      storeName: "Chicken Shop POS",
      whatsappReminderTemplate: "",
      billFooter: "",
      serverNowIso,
      balancePaise: 0,
      recomputedBalancePaise: 0,
      balanceMismatch: false,
      timelineTruncated: false,
      totalEntriesCount: 0,
      hasLastOrder: false,
      lastOrderSaleId: null,
      timeline: [],
      notFound: false,
      error: "Could not load customer account. Check your connection and try again.",
    };
  }

  if (!custData) {
    return {
      customer: null,
      storeName: "Chicken Shop POS",
      whatsappReminderTemplate: "",
      billFooter: "",
      serverNowIso,
      balancePaise: 0,
      recomputedBalancePaise: 0,
      balanceMismatch: false,
      timelineTruncated: false,
      totalEntriesCount: 0,
      hasLastOrder: false,
      lastOrderSaleId: null,
      timeline: [],
      notFound: true,
      error: null,
    };
  }

  const [ledgerResult, rpcBalResult, summaryResult, storeResult, lastSaleResult] =
    await Promise.all([
      supabase
        .from("ledger_entries")
        .select(
          "id, entry_type, amount_paise, payment_mode, note, created_at, sale_id, staff(name), sales!ledger_entries_store_sale_fkey(bill_no, total_paise, paid_paise, due_paise, voided_at)",
        )
        .eq("store_id", storeId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(TIMELINE_LIMIT),
      supabase.rpc("get_customer_balance", { p_customer_id: customerId }),
      supabase.rpc("get_customer_ledger_summary", {
        p_customer_id: customerId,
      }),
      supabase
        .from("stores")
        .select("name, whatsapp_reminder_template, bill_footer")
        .eq("id", storeId)
        .maybeSingle(),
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
    ledgerResult.error ||
    rpcBalResult.error ||
    summaryResult.error ||
    storeResult.error ||
    lastSaleResult.error
  ) {
    return {
      customer: null,
      storeName: "Chicken Shop POS",
      whatsappReminderTemplate: "",
      billFooter: "",
      serverNowIso,
      balancePaise: 0,
      recomputedBalancePaise: 0,
      balanceMismatch: false,
      timelineTruncated: false,
      totalEntriesCount: 0,
      hasLastOrder: false,
      lastOrderSaleId: null,
      timeline: [],
      notFound: false,
      error: "Could not load customer account. Check your connection and try again.",
    };
  }

  const cust = custData as CustomerDbRow;
  const rowsDesc = (ledgerResult.data ?? []) as LedgerDbRow[];

  const summaryRow = (
    Array.isArray(summaryResult.data)
      ? summaryResult.data[0]
      : summaryResult.data
  ) as LedgerSummaryRow | undefined;

  const totalEntriesCount = Number(summaryRow?.total_entries ?? rowsDesc.length);
  const timelineTruncated = totalEntriesCount > rowsDesc.length;

  const rpcBalancePaise = Number(rpcBalResult.data ?? 0);
  // Authoritative full-table recompute check from SQL summary RPC (never truncated by PostgREST max_rows)
  const recomputedBalancePaise = summaryRow
    ? Number(summaryRow.computed_balance_paise)
    : recomputeBalanceFromLedger(
        rowsDesc.map((r) => ({
          entryType: r.entry_type,
          amountPaise: r.amount_paise,
        })),
      );
  const balanceMismatch =
    !Number.isFinite(rpcBalancePaise) ||
    !Number.isFinite(recomputedBalancePaise) ||
    rpcBalancePaise !== recomputedBalancePaise;

  // Walk newest -> oldest starting from authoritative balance so windowed timelines stay exact
  let runningAfter = Number.isFinite(rpcBalancePaise)
    ? rpcBalancePaise
    : recomputedBalancePaise;

  const timeline: LedgerTimelineEntry[] = rowsDesc.map((row) => {
    const entryRunningBalance = runningAfter;
    if (row.entry_type === "debit") {
      runningAfter -= row.amount_paise;
    } else if (
      row.entry_type === "payment" ||
      row.entry_type === "reversal"
    ) {
      runningAfter += row.amount_paise;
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
      saleBillNo:
        saleObj &&
        typeof saleObj.bill_no === "number" &&
        Number.isSafeInteger(saleObj.bill_no) &&
        saleObj.bill_no > 0
          ? saleObj.bill_no
          : null,
      saleTotalPaise: saleObj ? saleObj.total_paise : null,
      salePaidPaise: saleObj ? saleObj.paid_paise : null,
      saleDuePaise: saleObj ? saleObj.due_paise : null,
      saleVoided: Boolean(saleObj?.voided_at),
      runningBalancePaise: entryRunningBalance,
    };
  });

  const storeRow = storeResult.data as {
    name: string;
    whatsapp_reminder_template?: string | null;
    bill_footer?: string | null;
  } | null;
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
    whatsappReminderTemplate: storeRow?.whatsapp_reminder_template ?? "",
    billFooter: storeRow?.bill_footer ?? "",
    serverNowIso,
    balancePaise: Number.isFinite(rpcBalancePaise)
      ? rpcBalancePaise
      : recomputedBalancePaise,
    recomputedBalancePaise,
    balanceMismatch,
    timelineTruncated,
    totalEntriesCount,
    hasLastOrder: Boolean(lastSale),
    lastOrderSaleId: lastSale?.id ?? null,
    timeline,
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
  activeCustomerIds: Set<string>,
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
      .select(
        "product_id, product_name, unit, unit_price_paise, entry_mode, quantity, line_total_paise, options",
      )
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
    entry_mode?: "weight" | "amount";
    quantity: number;
    line_total_paise: number;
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
    const liveVariantSet = new Set(live.variants);
    const variants = Array.isArray(opt.variants)
      ? opt.variants.filter(
          (v): v is string => typeof v === "string" && liveVariantSet.has(v),
        )
      : [];

    const isAmountMode = row.entry_mode === "amount" && live.unit === "kg";
    let quantity = row.quantity;
    let amountPaise: number | undefined;
    if (isAmountMode) {
      amountPaise = row.line_total_paise;
      if (live.pricePaise <= 0 || amountPaise < MIN_AMOUNT_ENTRY_PAISE) {
        skippedItems.push({
          productName: live.name,
          reason: "inactive",
        });
        continue;
      }
      try {
        quantity = deriveGramsFromAmountPaise(amountPaise, live.pricePaise);
        if (quantity > 500_000) {
          skippedItems.push({
            productName: live.name,
            reason: "inactive",
          });
          continue;
        }
      } catch {
        skippedItems.push({
          productName: live.name,
          reason: "inactive",
        });
        continue;
      }
    }

    items.push({
      productId: live.id,
      productName: live.name,
      unit: live.unit,
      entryMode: isAmountMode ? "amount" : "weight",
      ...(amountPaise !== undefined ? { amountPaise } : {}),
      quantity,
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
    customerFound: activeCustomerIds.has(customerId),
    items,
    skippedItems,
  };
}
