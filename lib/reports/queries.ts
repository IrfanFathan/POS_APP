import {
  formatBillNumber,
  formatTokenNumber,
  type OrderStatus,
  type ProductUnit,
} from "@/lib/format";
import type { PaymentMode } from "@/lib/sales/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  buildSalesTrendBuckets,
  type CsvSaleRow,
  type ReportRangeKey,
  type ReportTrendBucket,
} from "./validation";

const SALES_LOG_LIMIT = 200;
const CSV_PAGE_SIZE = 1000;
const CSV_MAX_ROWS = 10_000;

export type ReportTopItem = {
  productId: string;
  productName: string;
  unit: ProductUnit;
  qtySum: number;
  revenuePaise: number;
  hasDerivedQuantity?: boolean;
};

export type ReportStaffSummary = {
  staffId: string;
  staffName: string;
  billsCount: number;
  totalPaise: number;
};

export type ReportStaffOption = {
  id: string;
  name: string;
};

export type OrdersReportMetrics = {
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  cancelledAfterPrepOrders: number;
  wasteOrdersCount: number;
  wasteEstimatedPaise: number;
  openOrdersNow: number;
  avgPrepMinutes: number;
  avgTotalMinutes: number;
  urgentExceededCount: number;
};

export type OrdersLogRow = {
  id: string;
  tokenNo: number;
  tokenNumber: string;
  tokenDate: string;
  status: OrderStatus;
  createdAt: string;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  staffName: string;
  customerName: string;
  totalPaise: number;
  billNumber: string | null;
  saleId: string | null;
  cancelReason: string | null;
  isWaste: boolean;
};

export type SalesReportData = {
  totalBills: number;
  voidedBills: number;
  totalSalesPaise: number;
  cashPaise: number;
  upiPaise: number;
  splitPaidPaise: number;
  creditPaise: number;
  outstandingDuePaise: number;
  dueCustomerCount: number;
  topItems: ReportTopItem[];
  salesByStaff: ReportStaffSummary[];
  staffOptions: ReportStaffOption[];
  ordersReport: OrdersReportMetrics | null;
  error: string | null;
};

export type SalesLogRow = {
  id: string;
  billNo: number;
  billNumber: string;
  createdAt: string;
  staffId: string;
  staffName: string;
  customerId: string | null;
  customerName: string;
  paymentMode: PaymentMode;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  voidedAt: string | null;
  voidReason: string | null;
};

export type SaleDetailData = {
  sale: {
    id: string;
    billNo: number;
    billNumber: string;
    createdAt: string;
    storeName?: string;
    storeAddress?: string;
    storePhone?: string;
    billHeader?: string;
    billFooter?: string;
    whatsappTemplate?: string;
    staffName: string;
    customerId: string | null;
    customerName: string;
    customerPhone?: string | null;
    customerBalancePaise?: number | null;
    paymentMode: PaymentMode;
    subtotalPaise: number;
    discountPaise: number;
    totalPaise: number;
    paidPaise: number;
    duePaise: number;
    voidedAt: string | null;
    voidedByName: string | null;
    voidReason: string | null;
    items: Array<{
      id: string;
      productName: string;
      unit: ProductUnit;
      unitPricePaise: number;
      entryMode?: "weight" | "amount";
      quantity: number;
      lineTotalPaise: number;
      variants: string[];
      actualWeightG?: number | null;
    }>;
  } | null;
  notFound: boolean;
  error: string | null;
};

export type WhatsAppSettingsData = {
  storeName: string;
  billFooter: string;
  whatsappTemplate: string;
  whatsappReminderTemplate: string;
  whatsappReadyTemplate: string;
  whatsappAskBeforeSend: boolean;
  error: string | null;
};

type ReportRpcRow = {
  total_bills: number | string;
  voided_bills: number | string;
  total_sales_paise: number | string;
  cash_paise: number | string;
  upi_paise: number | string;
  split_paid_paise: number | string;
  credit_paise: number | string;
  outstanding_due_paise: number | string;
  due_customer_count: number | string;
  top_items: unknown;
  sales_by_staff: unknown;
};

type SaleLogDbRow = {
  id: string;
  bill_no: number;
  created_at: string;
  staff_id: string;
  customer_id: string | null;
  payment_mode: PaymentMode;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  paid_paise: number;
  due_paise: number;
  voided_at: string | null;
  void_reason: string | null;
  staff: { name: string } | Array<{ name: string }> | null;
  customers: { name: string } | Array<{ name: string }> | null;
};

function mapSaleLogRow(row: SaleLogDbRow): SalesLogRow {
  const staffObj = Array.isArray(row.staff) ? row.staff[0] : row.staff;
  const custObj = Array.isArray(row.customers)
    ? row.customers[0]
    : row.customers;
  return {
    id: row.id,
    billNo: row.bill_no,
    billNumber: formatBillNumber(row.bill_no),
    createdAt: row.created_at,
    staffId: row.staff_id,
    staffName: staffObj?.name ?? "Staff",
    customerId: row.customer_id,
    customerName: custObj?.name ?? "Walk-in",
    paymentMode: row.payment_mode,
    subtotalPaise: row.subtotal_paise,
    discountPaise: row.discount_paise,
    totalPaise: row.total_paise,
    paidPaise: row.paid_paise,
    duePaise: row.due_paise,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
  };
}

export async function getSalesReportData(params: {
  storeId: string;
  startAtIso: string;
  endAtIso: string;
  staffId: string | null;
}): Promise<SalesReportData> {
  const supabase = await createServerSupabaseClient();

  const [reportResult, staffResult, ordersReportResult] = await Promise.all([
    supabase.rpc("get_sales_report", {
      p_start_at: params.startAtIso,
      p_end_at: params.endAtIso,
      p_staff_id: params.staffId,
    }),
    supabase
      .from("staff")
      .select("id, name")
      .eq("store_id", params.storeId)
      .order("name", { ascending: true }),
    supabase.rpc("get_orders_report", {
      p_start_at: params.startAtIso,
      p_end_at: params.endAtIso,
      p_staff_id: params.staffId,
    }),
  ]);

  if (reportResult.error || staffResult.error) {
    return {
      totalBills: 0,
      voidedBills: 0,
      totalSalesPaise: 0,
      cashPaise: 0,
      upiPaise: 0,
      splitPaidPaise: 0,
      creditPaise: 0,
      outstandingDuePaise: 0,
      dueCustomerCount: 0,
      topItems: [],
      salesByStaff: [],
      staffOptions: [],
      ordersReport: null,
      error: "Could not load reports. Check your connection and try again.",
    };
  }

  const row = (
    Array.isArray(reportResult.data) ? reportResult.data[0] : reportResult.data
  ) as ReportRpcRow | undefined;

  const rawItems = Array.isArray(row?.top_items) ? row.top_items : [];
  const topItems: ReportTopItem[] = rawItems.map((item) => {
    const obj = item as Record<string, unknown>;
    return {
      productId: String(obj.product_id ?? ""),
      productName: String(obj.product_name ?? "Item"),
      unit:
        obj.unit === "piece" || obj.unit === "pack" ? obj.unit : "kg",
      qtySum: Number(obj.qty_sum ?? 0),
      revenuePaise: Number(obj.revenue_paise ?? 0),
      hasDerivedQuantity: Boolean(obj.has_derived_quantity),
    };
  });

  const rawStaff = Array.isArray(row?.sales_by_staff) ? row.sales_by_staff : [];
  const salesByStaff: ReportStaffSummary[] = rawStaff.map((st) => {
    const obj = st as Record<string, unknown>;
    return {
      staffId: String(obj.staff_id ?? ""),
      staffName: String(obj.staff_name ?? "Staff"),
      billsCount: Number(obj.bills_count ?? 0),
      totalPaise: Number(obj.total_paise ?? 0),
    };
  });

  const rawOrd = Array.isArray(ordersReportResult.data)
    ? ordersReportResult.data[0]
    : ordersReportResult.data;
  const ordRow = rawOrd as Record<string, unknown> | undefined;
  const ordersReport: OrdersReportMetrics | null =
    !ordersReportResult.error && ordRow
      ? {
          totalOrders: Number(ordRow.total_orders ?? 0),
          completedOrders: Number(ordRow.completed_orders ?? 0),
          cancelledOrders: Number(ordRow.cancelled_orders ?? 0),
          cancelledAfterPrepOrders: Number(ordRow.cancelled_after_prep_orders ?? 0),
          wasteOrdersCount: Number(ordRow.waste_orders_count ?? 0),
          wasteEstimatedPaise: Number(ordRow.waste_estimated_paise ?? 0),
          openOrdersNow: Number(ordRow.open_orders_now ?? 0),
          avgPrepMinutes: Number(ordRow.avg_prep_minutes ?? 0),
          avgTotalMinutes: Number(ordRow.avg_total_minutes ?? 0),
          urgentExceededCount: Number(ordRow.urgent_exceeded_count ?? 0),
        }
      : null;

  return {
    totalBills: Number(row?.total_bills ?? 0),
    voidedBills: Number(row?.voided_bills ?? 0),
    totalSalesPaise: Number(row?.total_sales_paise ?? 0),
    cashPaise: Number(row?.cash_paise ?? 0),
    upiPaise: Number(row?.upi_paise ?? 0),
    splitPaidPaise: Number(row?.split_paid_paise ?? 0),
    creditPaise: Number(row?.credit_paise ?? 0),
    outstandingDuePaise: Number(row?.outstanding_due_paise ?? 0),
    dueCustomerCount: Number(row?.due_customer_count ?? 0),
    topItems,
    salesByStaff,
    staffOptions: (
      (staffResult.data ?? []) as Array<{ id: string; name: string }>
    ).map((s) => ({ id: s.id, name: s.name })),
    ordersReport,
    error: null,
  };
}

export async function getSalesTrendData(params: {
  storeId: string;
  range: ReportRangeKey;
  startDate: string;
  endDate: string;
  startAtIso: string;
  endAtIso: string;
  staffId: string | null;
}): Promise<ReportTrendBucket[]> {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("sales")
    .select("created_at, total_paise")
    .eq("store_id", params.storeId)
    .is("voided_at", null)
    .gte("created_at", params.startAtIso)
    .lt("created_at", params.endAtIso)
    .order("created_at", { ascending: true })
    .limit(5000);

  if (params.staffId) {
    query = query.eq("staff_id", params.staffId);
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const rows = (data as Array<{ created_at: string; total_paise: number }>).map(
    (r) => ({
      createdAt: r.created_at,
      totalPaise: Number(r.total_paise ?? 0),
    }),
  );

  return buildSalesTrendBuckets({
    rows,
    range: params.range,
    startDate: params.startDate,
    endDate: params.endDate,
  });
}

export async function getSalesLogData(params: {
  storeId: string;
  startAtIso: string;
  endAtIso: string;
  staffId: string | null;
}): Promise<{
  sales: SalesLogRow[];
  truncated: boolean;
  staffOptions: ReportStaffOption[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("sales")
    .select(
      "id, bill_no, created_at, staff_id, customer_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, voided_at, void_reason, staff!sales_store_staff_fkey(name), customers(name)",
    )
    .eq("store_id", params.storeId)
    .gte("created_at", params.startAtIso)
    .lt("created_at", params.endAtIso)
    .order("created_at", { ascending: false })
    .order("bill_no", { ascending: false })
    .limit(SALES_LOG_LIMIT + 1);

  if (params.staffId) {
    query = query.eq("staff_id", params.staffId);
  }

  const [salesRes, staffRes] = await Promise.all([
    query,
    supabase
      .from("staff")
      .select("id, name")
      .eq("store_id", params.storeId)
      .order("name", { ascending: true }),
  ]);

  if (salesRes.error || staffRes.error) {
    return {
      sales: [],
      truncated: false,
      staffOptions: [],
      error: "Could not load sales log. Try again.",
    };
  }

  const rawRows = (salesRes.data ?? []) as SaleLogDbRow[];
  const truncated = rawRows.length > SALES_LOG_LIMIT;
  const sales = rawRows.slice(0, SALES_LOG_LIMIT).map(mapSaleLogRow);

  return {
    sales,
    truncated,
    staffOptions: (
      (staffRes.data ?? []) as Array<{ id: string; name: string }>
    ).map((s) => ({ id: s.id, name: s.name })),
    error: null,
  };
}

/**
 * Paginates across PostgREST 1,000-row pages up to CSV_MAX_ROWS so busy ranges
 * are never silently clipped at 1,000 rows.
 */
export async function getSalesForCsvExport(params: {
  storeId: string;
  startAtIso: string;
  endAtIso: string;
  staffId: string | null;
}): Promise<{ rows: CsvSaleRow[]; truncated: boolean; error: string | null }> {
  const supabase = await createServerSupabaseClient();
  const rows: CsvSaleRow[] = [];
  let offset = 0;
  let truncated = false;

  while (offset < CSV_MAX_ROWS) {
    const end = offset + CSV_PAGE_SIZE - 1;
    let query = supabase
      .from("sales")
      .select(
        "id, bill_no, created_at, staff_id, customer_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, voided_at, void_reason, staff!sales_store_staff_fkey(name), customers(name)",
      )
      .eq("store_id", params.storeId)
      .gte("created_at", params.startAtIso)
      .lt("created_at", params.endAtIso)
      .order("created_at", { ascending: false })
      .order("bill_no", { ascending: false })
      .range(offset, end);

    if (params.staffId) {
      query = query.eq("staff_id", params.staffId);
    }

    const { data, error } = await query;
    if (error) {
      return { rows: [], truncated: false, error: "Could not export report." };
    }

    const batch = (data ?? []) as SaleLogDbRow[];
    for (const raw of batch) {
      const s = mapSaleLogRow(raw);
      rows.push({
        billNumber: s.billNumber,
        createdAt: s.createdAt,
        staffName: s.staffName,
        customerName: s.customerName,
        paymentMode: s.paymentMode,
        subtotalPaise: s.subtotalPaise,
        discountPaise: s.discountPaise,
        totalPaise: s.totalPaise,
        paidPaise: s.paidPaise,
        duePaise: s.duePaise,
        voided: Boolean(s.voidedAt),
        voidReason: s.voidReason ?? "",
      });
    }

    if (batch.length < CSV_PAGE_SIZE) {
      break;
    }

    offset += CSV_PAGE_SIZE;
    if (offset >= CSV_MAX_ROWS) {
      truncated = true;
    }
  }

  return { rows, truncated, error: null };
}

export async function getSaleDetailData(
  storeId: string,
  saleId: string,
): Promise<SaleDetailData> {
  const supabase = await createServerSupabaseClient();

  const { data: saleData, error: saleErr } = await supabase
    .from("sales")
    .select(
      "id, bill_no, created_at, customer_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, voided_at, voided_by, void_reason, staff!sales_store_staff_fkey(name), customers(name, phone)",
    )
    .eq("store_id", storeId)
    .eq("id", saleId)
    .maybeSingle();

  if (saleErr) {
    return {
      sale: null,
      notFound: false,
      error: "Could not load bill details. Try again.",
    };
  }

  if (!saleData) {
    return { sale: null, notFound: true, error: null };
  }

  type DetailSaleRow = {
    id: string;
    bill_no: number;
    created_at: string;
    customer_id: string | null;
    payment_mode: PaymentMode;
    subtotal_paise: number;
    discount_paise: number;
    total_paise: number;
    paid_paise: number;
    due_paise: number;
    voided_at: string | null;
    voided_by: string | null;
    void_reason: string | null;
    staff: { name: string } | Array<{ name: string }> | null;
    customers:
      | { name: string; phone: string | null }
      | Array<{ name: string; phone: string | null }>
      | null;
  };

  type DetailItemRow = {
    id: string;
    product_name: string;
    unit: ProductUnit;
    unit_price_paise: number;
    entry_mode?: "weight" | "amount";
    quantity: number;
    line_total_paise: number;
    options: unknown;
  };

  const sale = saleData as DetailSaleRow;
  const [itemsRes, voidedByRes, storeRes, balanceRes] = await Promise.all([
    supabase
      .from("sale_items")
      .select(
        "id, product_name, unit, unit_price_paise, entry_mode, quantity, line_total_paise, options",
      )
      .eq("store_id", storeId)
      .eq("sale_id", saleId)
      .order("created_at", { ascending: true }),
    sale.voided_by
      ? supabase
          .from("staff")
          .select("name")
          .eq("store_id", storeId)
          .eq("id", sale.voided_by)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("stores")
      .select("name, address, phone, bill_header, bill_footer, whatsapp_template")
      .eq("id", storeId)
      .maybeSingle(),
    sale.customer_id
      ? supabase.rpc("get_customer_balance", {
          p_customer_id: sale.customer_id,
        })
      : Promise.resolve({ data: 0, error: null }),
  ]);

  if (itemsRes.error || voidedByRes.error || storeRes.error) {
    return {
      sale: null,
      notFound: false,
      error: "Could not load bill details. Try again.",
    };
  }

  const staffObj = Array.isArray(sale.staff) ? sale.staff[0] : sale.staff;
  const custObj = Array.isArray(sale.customers)
    ? sale.customers[0]
    : sale.customers;
  const voidedByObj = voidedByRes.data as { name: string } | null;
  const storeObj = storeRes.data as {
    name: string;
    address: string;
    phone: string;
    bill_header: string;
    bill_footer: string;
    whatsapp_template: string;
  } | null;
  const customerBalancePaise =
    !balanceRes.error && typeof balanceRes.data === "number"
      ? balanceRes.data
      : null;

  return {
    sale: {
      id: sale.id,
      billNo: sale.bill_no,
      billNumber: formatBillNumber(sale.bill_no),
      createdAt: sale.created_at,
      storeName: storeObj?.name ?? "Chicken Shop POS",
      storeAddress: storeObj?.address ?? "",
      storePhone: storeObj?.phone ?? "",
      billHeader: storeObj?.bill_header ?? "",
      billFooter: storeObj?.bill_footer ?? "",
      whatsappTemplate: storeObj?.whatsapp_template ?? "",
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
      voidedAt: sale.voided_at,
      voidedByName: voidedByObj?.name ?? null,
      voidReason: sale.void_reason,
      items: ((itemsRes.data ?? []) as DetailItemRow[]).map((item) => {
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
          variants: Array.isArray(opt.variants)
            ? opt.variants.filter((v): v is string => typeof v === "string")
            : [],
          actualWeightG:
            typeof opt.actual_weight_g === "number" &&
            Number.isSafeInteger(opt.actual_weight_g) &&
            opt.actual_weight_g > 0
              ? opt.actual_weight_g
              : null,
        };
      }),
    },
    notFound: false,
    error: null,
  };
}

export async function getWhatsAppSettings(
  storeId: string,
): Promise<WhatsAppSettingsData> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("stores")
    .select(
      "name, bill_footer, whatsapp_template, whatsapp_reminder_template, whatsapp_ready_template, whatsapp_ask_before_send",
    )
    .eq("id", storeId)
    .maybeSingle();

  if (error || !data) {
    return {
      storeName: "Chicken Shop POS",
      billFooter: "",
      whatsappTemplate: "",
      whatsappReminderTemplate: "",
      whatsappReadyTemplate: "",
      whatsappAskBeforeSend: true,
      error: "Could not load WhatsApp settings. Try again.",
    };
  }

  const row = data as {
    name: string;
    bill_footer: string;
    whatsapp_template: string;
    whatsapp_reminder_template: string;
    whatsapp_ready_template: string;
    whatsapp_ask_before_send: boolean;
  };

  return {
    storeName: row.name,
    billFooter: row.bill_footer ?? "",
    whatsappTemplate: row.whatsapp_template ?? "",
    whatsappReminderTemplate: row.whatsapp_reminder_template ?? "",
    whatsappReadyTemplate: row.whatsapp_ready_template ?? "",
    whatsappAskBeforeSend: Boolean(row.whatsapp_ask_before_send),
    error: null,
  };
}

export async function getOrdersLogData(params: {
  storeId: string;
  startAtIso: string;
  endAtIso: string;
  staffId: string | null;
}): Promise<{
  orders: OrdersLogRow[];
  truncated: boolean;
  staffOptions: ReportStaffOption[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  let ordersQuery = supabase
    .from("orders")
    .select(
      "id, token_no, token_date, status, created_at, ready_at, completed_at, cancelled_at, total_paise, sale_id, cancel_reason, is_waste, creator:staff!orders_store_created_by_fkey(name), customers(name), sales!orders_store_sale_fkey(bill_no)",
    )
    .eq("store_id", params.storeId)
    .gte("created_at", params.startAtIso)
    .lt("created_at", params.endAtIso)
    .order("created_at", { ascending: false })
    .limit(SALES_LOG_LIMIT + 1);

  if (params.staffId) {
    ordersQuery = ordersQuery.eq("created_by", params.staffId);
  }

  const [ordersRes, staffRes] = await Promise.all([
    ordersQuery,
    supabase
      .from("staff")
      .select("id, name")
      .eq("store_id", params.storeId)
      .order("name", { ascending: true }),
  ]);

  if (ordersRes.error || staffRes.error) {
    return {
      orders: [],
      truncated: false,
      staffOptions: [],
      error: "Could not load orders log. Try again.",
    };
  }

  const rows = (ordersRes.data ?? []) as Array<{
    id: string;
    token_no: number;
    token_date: string;
    status: OrderStatus;
    created_at: string;
    ready_at: string | null;
    completed_at: string | null;
    cancelled_at: string | null;
    total_paise: number;
    sale_id: string | null;
    cancel_reason: string | null;
    is_waste: boolean;
    creator: { name: string } | Array<{ name: string }> | null;
    customers: { name: string } | Array<{ name: string }> | null;
    sales: { bill_no: number } | Array<{ bill_no: number }> | null;
  }>;

  const truncated = rows.length > SALES_LOG_LIMIT;
  const sliced = truncated ? rows.slice(0, SALES_LOG_LIMIT) : rows;

  return {
    orders: sliced.map((row) => {
      const creator = Array.isArray(row.creator) ? row.creator[0] : row.creator;
      const cust = Array.isArray(row.customers)
        ? row.customers[0]
        : row.customers;
      const sale = Array.isArray(row.sales) ? row.sales[0] : row.sales;
      return {
        id: row.id,
        tokenNo: row.token_no,
        tokenNumber: formatTokenNumber(row.token_no),
        tokenDate: row.token_date,
        status: row.status,
        createdAt: row.created_at,
        readyAt: row.ready_at,
        completedAt: row.completed_at,
        cancelledAt: row.cancelled_at,
        staffName: creator?.name ?? "Staff",
        customerName: cust?.name ?? "Walk-in",
        totalPaise: row.total_paise,
        billNumber:
          sale && Number.isSafeInteger(sale.bill_no) && sale.bill_no > 0
            ? formatBillNumber(sale.bill_no)
            : null,
        saleId: row.sale_id,
        cancelReason: row.cancel_reason,
        isWaste: Boolean(row.is_waste),
      };
    }),
    truncated,
    staffOptions: (
      (staffRes.data ?? []) as Array<{ id: string; name: string }>
    ).map((s) => ({ id: s.id, name: s.name })),
    error: null,
  };
}
