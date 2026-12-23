import { formatBillNumber, type ProductUnit } from "@/lib/format";
import type { PaymentMode } from "@/lib/sales/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CsvSaleRow } from "./validation";

const SALES_LOG_LIMIT = 200;
const CSV_PAGE_SIZE = 1000;
const CSV_MAX_ROWS = 10_000;

export type ReportTopItem = {
  productId: string;
  productName: string;
  unit: ProductUnit;
  qtySum: number;
  revenuePaise: number;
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
    voidedByName: string | null;
    voidReason: string | null;
    items: Array<{
      id: string;
      productName: string;
      unit: ProductUnit;
      unitPricePaise: number;
      quantity: number;
      lineTotalPaise: number;
      variants: string[];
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

  const [reportResult, staffResult] = await Promise.all([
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
    error: null,
  };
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
      "id, bill_no, created_at, customer_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, voided_at, voided_by, void_reason, staff!sales_store_staff_fkey(name), customers(name)",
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
    customers: { name: string } | Array<{ name: string }> | null;
  };

  type DetailItemRow = {
    id: string;
    product_name: string;
    unit: ProductUnit;
    unit_price_paise: number;
    quantity: number;
    line_total_paise: number;
    options: unknown;
  };

  const sale = saleData as DetailSaleRow;
  const [itemsRes, voidedByRes] = await Promise.all([
    supabase
      .from("sale_items")
      .select(
        "id, product_name, unit, unit_price_paise, quantity, line_total_paise, options",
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
  ]);

  if (itemsRes.error || voidedByRes.error) {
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

  return {
    sale: {
      id: sale.id,
      billNo: sale.bill_no,
      billNumber: formatBillNumber(sale.bill_no),
      createdAt: sale.created_at,
      staffName: staffObj?.name ?? "Staff",
      customerId: sale.customer_id,
      customerName: custObj?.name ?? "Walk-in",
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
            ? (item.options as { variants?: unknown })
            : {};
        return {
          id: item.id,
          productName: item.product_name,
          unit: item.unit,
          unitPricePaise: item.unit_price_paise,
          quantity: item.quantity,
          lineTotalPaise: item.line_total_paise,
          variants: Array.isArray(opt.variants)
            ? opt.variants.filter((v): v is string => typeof v === "string")
            : [],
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
      "name, bill_footer, whatsapp_template, whatsapp_reminder_template, whatsapp_ask_before_send",
    )
    .eq("id", storeId)
    .maybeSingle();

  if (error || !data) {
    return {
      storeName: "Chicken Shop POS",
      billFooter: "",
      whatsappTemplate: "",
      whatsappReminderTemplate: "",
      whatsappAskBeforeSend: true,
      error: "Could not load WhatsApp settings. Try again.",
    };
  }

  const row = data as {
    name: string;
    bill_footer: string;
    whatsapp_template: string;
    whatsapp_reminder_template: string;
    whatsapp_ask_before_send: boolean;
  };

  return {
    storeName: row.name,
    billFooter: row.bill_footer ?? "",
    whatsappTemplate: row.whatsapp_template ?? "",
    whatsappReminderTemplate: row.whatsapp_reminder_template ?? "",
    whatsappAskBeforeSend: Boolean(row.whatsapp_ask_before_send),
    error: null,
  };
}
