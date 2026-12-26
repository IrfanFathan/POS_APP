import {
  formatBillNumber,
  formatTokenNumber,
  type OrderStatus,
  type PricingBasis,
  type ProductUnit,
} from "@/lib/format";
import type { SellCustomer } from "@/lib/sales/queries";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type StoreOrderSettings = {
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  billHeader?: string;
  billFooter?: string;
  timezone: string;
  defaultPricingBasis: PricingBasis;
  warnMinutes: number;
  urgentMinutes: number;
  whatsappReadyTemplate: string;
};

export type OrderItemView = {
  id: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  unitPricePaise: number;
  pricingBasis: PricingBasis;
  entryMode?: "weight" | "amount";
  plannedQuantity: number;
  finalQuantity: number | null;
  lineTotalPaise: number;
  variants: string[];
};

export type OrderSummaryView = {
  id: string;
  tokenNo: number;
  tokenNumber: string;
  tokenDate: string;
  status: OrderStatus;
  version: number;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  createdByName: string;
  preparedByName: string | null;
  completedByName: string | null;
  cancelledByName: string | null;
  saleId: string | null;
  billNumber: string | null;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  notes: string;
  cancelReason: string | null;
  isWaste: boolean;
  preparingAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: OrderItemView[];
};

export type OrderEventView = {
  id: string;
  eventType:
    | "created"
    | "items_updated"
    | "weight_updated"
    | "status_changed"
    | "completed"
    | "cancelled";
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  reason: string | null;
  staffName: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type OrderStripItem = {
  id: string;
  tokenNo: number;
  tokenNumber: string;
  status: OrderStatus;
  customerName: string;
  totalPaise: number;
  itemCount: number;
  createdAt: string;
};

type StoreSettingsDbRow = {
  name: string;
  address: string;
  phone: string;
  bill_header: string;
  bill_footer: string;
  timezone: string;
  default_pricing_basis: PricingBasis;
  order_warn_minutes: number;
  order_urgent_minutes: number;
  whatsapp_ready_template: string;
};

type OrderDbRow = {
  id: string;
  token_no: number;
  token_date: string;
  status: OrderStatus;
  version: number;
  customer_id: string | null;
  sale_id: string | null;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  notes: string;
  cancel_reason: string | null;
  is_waste: boolean;
  preparing_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  customers:
    | { name: string; phone: string | null }
    | Array<{ name: string; phone: string | null }>
    | null;
  creator: { name: string } | Array<{ name: string }> | null;
  preparer: { name: string } | Array<{ name: string }> | null;
  completer: { name: string } | Array<{ name: string }> | null;
  canceller: { name: string } | Array<{ name: string }> | null;
  sales: { bill_no: number } | Array<{ bill_no: number }> | null;
  order_items: Array<{
    id: string;
    product_id: string;
    product_name: string;
    unit: ProductUnit;
    unit_price_paise: number;
    pricing_basis: PricingBasis;
    entry_mode?: "weight" | "amount";
    planned_quantity: number;
    final_quantity: number | null;
    line_total_paise: number;
    options: unknown;
  }> | null;
};

const ORDER_SELECT = `
  id,
  token_no,
  token_date,
  status,
  version,
  customer_id,
  sale_id,
  subtotal_paise,
  discount_paise,
  total_paise,
  notes,
  cancel_reason,
  is_waste,
  preparing_at,
  ready_at,
  completed_at,
  cancelled_at,
  created_at,
  customers(name, phone),
  creator:staff!orders_store_created_by_fkey(name),
  preparer:staff!orders_store_prepared_by_fkey(name),
  completer:staff!orders_store_completed_by_fkey(name),
  canceller:staff!orders_store_cancelled_by_fkey(name),
  sales!orders_store_sale_fkey(bill_no),
  order_items(
    id,
    product_id,
    product_name,
    unit,
    unit_price_paise,
    pricing_basis,
    entry_mode,
    planned_quantity,
    final_quantity,
    line_total_paise,
    options
  )
`;

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function parseVariants(options: unknown): string[] {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return [];
  }
  const variants = (options as { variants?: unknown }).variants;
  if (!Array.isArray(variants)) return [];
  return variants.filter((v): v is string => typeof v === "string");
}

function mapOrderRow(row: OrderDbRow): OrderSummaryView {
  const cust = unwrapOne(row.customers);
  const creator = unwrapOne(row.creator);
  const preparer = unwrapOne(row.preparer);
  const completer = unwrapOne(row.completer);
  const canceller = unwrapOne(row.canceller);
  const sale = unwrapOne(row.sales);

  return {
    id: row.id,
    tokenNo: row.token_no,
    tokenNumber: formatTokenNumber(row.token_no),
    tokenDate: row.token_date,
    status: row.status,
    version: row.version,
    customerId: row.customer_id,
    customerName: cust?.name ?? "Walk-in",
    customerPhone: cust?.phone ?? null,
    createdByName: creator?.name ?? "Staff",
    preparedByName: preparer?.name ?? null,
    completedByName: completer?.name ?? null,
    cancelledByName: canceller?.name ?? null,
    saleId: row.sale_id,
    billNumber:
      sale && Number.isSafeInteger(sale.bill_no) && sale.bill_no > 0
        ? formatBillNumber(sale.bill_no)
        : null,
    subtotalPaise: row.subtotal_paise,
    discountPaise: row.discount_paise,
    totalPaise: row.total_paise,
    notes: row.notes ?? "",
    cancelReason: row.cancel_reason ?? null,
    isWaste: Boolean(row.is_waste),
    preparingAt: row.preparing_at,
    readyAt: row.ready_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    createdAt: row.created_at,
    items: (row.order_items ?? []).map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      unit: item.unit,
      unitPricePaise: item.unit_price_paise,
      pricingBasis: item.pricing_basis ?? "final_weight",
      entryMode: item.entry_mode === "amount" ? "amount" : "weight",
      plannedQuantity: item.planned_quantity,
      finalQuantity: item.final_quantity,
      lineTotalPaise: item.line_total_paise,
      variants: parseVariants(item.options),
    })),
  };
}

export async function getStoreOrderSettings(
  storeId: string,
): Promise<StoreOrderSettings> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("stores")
    .select(
      "name, address, phone, bill_header, bill_footer, timezone, default_pricing_basis, order_warn_minutes, order_urgent_minutes, whatsapp_ready_template",
    )
    .eq("id", storeId)
    .maybeSingle();

  const row = data as StoreSettingsDbRow | null;
  return {
    storeName: row?.name ?? "Chicken Shop POS",
    storeAddress: row?.address ?? "",
    storePhone: row?.phone ?? "",
    billHeader: row?.bill_header ?? "",
    billFooter: row?.bill_footer ?? "",
    timezone: row?.timezone ?? "Asia/Kolkata",
    defaultPricingBasis: row?.default_pricing_basis ?? "final_weight",
    warnMinutes: row?.order_warn_minutes ?? 10,
    urgentMinutes: row?.order_urgent_minutes ?? 20,
    whatsappReadyTemplate: row?.whatsapp_ready_template ?? "",
  };
}

export async function getSellOrdersStripData(storeId: string): Promise<{
  orders: OrderStripItem[];
  settings: StoreOrderSettings;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const [settings, ordersRes] = await Promise.all([
    getStoreOrderSettings(storeId),
    supabase
      .from("orders")
      .select(
        "id, token_no, status, total_paise, created_at, customers(name), order_items(id)",
      )
      .eq("store_id", storeId)
      .in("status", ["new", "preparing", "ready"])
      .order("created_at", { ascending: true })
      .limit(50),
  ]);

  if (ordersRes.error) {
    return {
      orders: [],
      settings,
      error: "Could not load open orders.",
    };
  }

  const rows = (ordersRes.data ?? []) as Array<{
    id: string;
    token_no: number;
    status: OrderStatus;
    total_paise: number;
    created_at: string;
    customers: { name: string } | Array<{ name: string }> | null;
    order_items: Array<{ id: string }> | null;
  }>;

  return {
    orders: rows.map((row) => ({
      id: row.id,
      tokenNo: row.token_no,
      tokenNumber: formatTokenNumber(row.token_no),
      status: row.status,
      customerName: unwrapOne(row.customers)?.name ?? "Walk-in",
      totalPaise: row.total_paise,
      itemCount: row.order_items?.length ?? 0,
      createdAt: row.created_at,
    })),
    settings,
    error: null,
  };
}

export async function getOrdersQueueData(storeId: string): Promise<{
  orders: OrderSummaryView[];
  settings: StoreOrderSettings;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const [settings, ordersRes] = await Promise.all([
    getStoreOrderSettings(storeId),
    supabase
      .from("orders")
      .select(ORDER_SELECT)
      .eq("store_id", storeId)
      .in("status", ["new", "preparing", "ready"])
      .order("created_at", { ascending: true })
      .limit(150),
  ]);

  if (ordersRes.error) {
    return {
      orders: [],
      settings,
      error: "Could not load butcher queue. Try again.",
    };
  }

  return {
    orders: ((ordersRes.data ?? []) as OrderDbRow[]).map(mapOrderRow),
    settings,
    error: null,
  };
}

async function getStoreCustomersWithBalance(
  storeId: string,
): Promise<SellCustomer[]> {
  const supabase = await createServerSupabaseClient();
  const [custRes, balRes] = await Promise.all([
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
  ]);

  if (custRes.error || balRes.error) return [];
  const balMap = new Map<string, number>();
  for (const row of (balRes.data ?? []) as Array<{
    customer_id: string;
    balance_paise: number;
  }>) {
    balMap.set(row.customer_id, Number(row.balance_paise ?? 0));
  }

  return ((custRes.data ?? []) as Array<{ id: string; name: string; phone: string | null }>).map(
    (c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      balancePaise: balMap.get(c.id) ?? 0,
    }),
  );
}

export async function getPaymentPendingOrdersData(storeId: string): Promise<{
  orders: OrderSummaryView[];
  customers: SellCustomer[];
  settings: StoreOrderSettings;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const settings = await getStoreOrderSettings(storeId);
  const todayLocal = new Intl.DateTimeFormat("en-CA", {
    timeZone: settings.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [activeRes, historyRes, customers] = await Promise.all([
    supabase
      .from("orders")
      .select(ORDER_SELECT)
      .eq("store_id", storeId)
      .in("status", ["new", "preparing", "ready"])
      .order("created_at", { ascending: true })
      .limit(150),
    supabase
      .from("orders")
      .select(ORDER_SELECT)
      .eq("store_id", storeId)
      .eq("token_date", todayLocal)
      .in("status", ["completed", "cancelled"])
      .order("created_at", { ascending: false })
      .limit(100),
    getStoreCustomersWithBalance(storeId),
  ]);

  if (activeRes.error || historyRes.error) {
    return {
      orders: [],
      customers,
      settings,
      error: "Could not load payment pending orders. Try again.",
    };
  }

  const combined = [
    ...((activeRes.data ?? []) as OrderDbRow[]).map(mapOrderRow),
    ...((historyRes.data ?? []) as OrderDbRow[]).map(mapOrderRow),
  ];

  return {
    orders: combined,
    customers,
    settings,
    error: null,
  };
}

export async function getOrderDetailData(
  storeId: string,
  orderId: string,
): Promise<{
  order: OrderSummaryView | null;
  events: OrderEventView[];
  customers: SellCustomer[];
  settings: StoreOrderSettings;
  notFound: boolean;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const [settings, orderRes, eventsRes, customers] = await Promise.all([
    getStoreOrderSettings(storeId),
    supabase
      .from("orders")
      .select(ORDER_SELECT)
      .eq("store_id", storeId)
      .eq("id", orderId)
      .maybeSingle(),
    supabase
      .from("order_events")
      .select(
        "id, event_type, from_status, to_status, reason, metadata, created_at, staff(name)",
      )
      .eq("store_id", storeId)
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    getStoreCustomersWithBalance(storeId),
  ]);

  if (orderRes.error || eventsRes.error) {
    return {
      order: null,
      events: [],
      customers,
      settings,
      notFound: false,
      error: "Could not load order details. Try again.",
    };
  }

  if (!orderRes.data) {
    return {
      order: null,
      events: [],
      customers,
      settings,
      notFound: true,
      error: null,
    };
  }

  const events: OrderEventView[] = (
    (eventsRes.data ?? []) as Array<{
      id: string;
      event_type: OrderEventView["eventType"];
      from_status: OrderStatus | null;
      to_status: OrderStatus;
      reason: string | null;
      metadata: unknown;
      created_at: string;
      staff: { name: string } | Array<{ name: string }> | null;
    }>
  ).map((ev) => ({
    id: ev.id,
    eventType: ev.event_type,
    fromStatus: ev.from_status,
    toStatus: ev.to_status,
    reason: ev.reason,
    staffName: unwrapOne(ev.staff)?.name ?? "Staff",
    metadata:
      ev.metadata && typeof ev.metadata === "object" && !Array.isArray(ev.metadata)
        ? (ev.metadata as Record<string, unknown>)
        : {},
    createdAt: ev.created_at,
  }));

  return {
    order: mapOrderRow(orderRes.data as OrderDbRow),
    events,
    customers,
    settings,
    notFound: false,
    error: null,
  };
}

