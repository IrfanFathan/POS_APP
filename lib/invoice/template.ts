import { normalizeIndianPhone } from "@/lib/auth/phone";
import {
  computeLineTotalPaise,
  formatGrams,
  formatIstTime,
  formatPaise,
  formatPaymentMode,
  formatRate,
  type PaymentMode,
  type ProductUnit,
} from "@/lib/format";
import { renderTemplatePreview } from "@/lib/reports/validation";

export type InvoicePaperSize = "a4" | "80mm" | "58mm";

export const INVOICE_PAPER_STORAGE_KEY = "pos:invoice-paper-size";

export type InvoiceLineItem = {
  id: string;
  productName: string;
  unit: ProductUnit;
  unitPricePaise: number;
  entryMode?: "weight" | "amount";
  quantity: number;
  lineTotalPaise: number;
  variants?: string[];
  actualWeightG?: number | null;
};

export type InvoiceVoidInfo = {
  voidedAt: string;
  voidReason?: string | null;
  voidedByName?: string | null;
};

export type InvoiceData = {
  billNumber: string;
  createdAt: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  billHeader?: string;
  billFooter?: string;
  staffName: string;
  customerName: string;
  customerPhone?: string | null;
  customerBalancePaise?: number | null;
  paymentMode: PaymentMode;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  whatsappTemplate?: string;
  isPreview?: boolean;
  voidInfo?: InvoiceVoidInfo | null;
  items: InvoiceLineItem[];
};

export function isValidPaperSize(value: unknown): value is InvoicePaperSize {
  return value === "a4" || value === "80mm" || value === "58mm";
}

export function readSavedPaperSize(): InvoicePaperSize {
  if (typeof window === "undefined") return "a4";
  try {
    const raw = window.localStorage.getItem(INVOICE_PAPER_STORAGE_KEY);
    return isValidPaperSize(raw) ? raw : "a4";
  } catch {
    return "a4";
  }
}

export function savePaperSize(size: InvoicePaperSize): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INVOICE_PAPER_STORAGE_KEY, size);
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
  document.documentElement.dataset.paperSize = size;
}

export function applyPaperSizeForPrint(size: InvoicePaperSize): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.paperSize = size;
}

export function formatInvoiceQuantity(
  quantity: number,
  unit: ProductUnit,
): string {
  return unit === "kg" ? formatGrams(quantity) : `${quantity} ${unit}`;
}

export function formatDerivedWeightLabel(quantity: number): string {
  return quantity < 1000 ? `${quantity} g` : formatGrams(quantity);
}

export function formatInvoiceDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const datePart = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  const timePart = formatIstTime(iso);
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

/**
 * Normalizes cart/preview inputs into a canonical InvoiceData payload so
 * Bill Preview calculations always match server-persisted invoices.
 */
export function buildInvoicePreviewData(input: {
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  billHeader?: string;
  billFooter?: string;
  staffName: string;
  customerName: string;
  customerPhone?: string | null;
  customerBalancePaise?: number | null;
  paymentMode: PaymentMode;
  discountPaise: number;
  paidPaise: number;
  items: Array<{
    id: string;
    productName: string;
    unit: ProductUnit;
    unitPricePaise: number;
    entryMode?: "weight" | "amount";
    quantity: number;
    lineTotalPaise?: number;
    variants?: string[];
    actualWeightG?: number | null;
  }>;
}): InvoiceData {
  const normalizedItems: InvoiceLineItem[] = input.items.map((item) => {
    const entryMode = item.entryMode === "amount" ? "amount" : "weight";
    return {
      id: item.id,
      productName: item.productName,
      unit: item.unit,
      unitPricePaise: item.unitPricePaise,
      entryMode,
      quantity: item.quantity,
      lineTotalPaise:
        entryMode === "amount" && item.lineTotalPaise !== undefined
          ? item.lineTotalPaise
          : computeLineTotalPaise(
              item.quantity,
              item.unitPricePaise,
              item.unit,
            ),
      variants: item.variants,
      actualWeightG: item.actualWeightG ?? null,
    };
  });

  const subtotalPaise = normalizedItems.reduce(
    (sum, item) => sum + item.lineTotalPaise,
    0,
  );
  const safeDiscount = Math.min(
    subtotalPaise,
    Math.max(0, Math.trunc(input.discountPaise)),
  );
  const totalPaise = Math.max(0, subtotalPaise - safeDiscount);
  const safePaid =
    input.paymentMode === "credit"
      ? 0
      : input.paymentMode === "split"
        ? Math.min(totalPaise, Math.max(0, Math.trunc(input.paidPaise)))
        : totalPaise;
  const duePaise = Math.max(0, totalPaise - safePaid);

  return {
    billNumber: "PREVIEW",
    createdAt: new Date().toISOString(),
    storeName: input.storeName,
    storeAddress: input.storeAddress,
    storePhone: input.storePhone,
    billHeader: input.billHeader,
    billFooter: input.billFooter,
    staffName: input.staffName,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerBalancePaise: input.customerBalancePaise,
    paymentMode: input.paymentMode,
    subtotalPaise,
    discountPaise: safeDiscount,
    totalPaise,
    paidPaise: safePaid,
    duePaise,
    isPreview: true,
    items: normalizedItems,
  };
}

/**
 * Formats an InvoiceData object into plain text for WhatsApp sharing,
 * ensuring line items, variants, totals, branding, and notes match the printed invoice.
 */
export function buildWhatsAppInvoiceText(invoice: InvoiceData): string {
  const lines: string[] = [`*${invoice.storeName}*`];

  if (invoice.billHeader?.trim()) {
    lines.push(invoice.billHeader.trim());
  }
  if (invoice.storeAddress?.trim()) {
    lines.push(invoice.storeAddress.trim());
  }
  if (invoice.storePhone?.trim()) {
    lines.push(`Ph: ${invoice.storePhone.trim()}`);
  }

  const dateTime = formatInvoiceDateTime(invoice.createdAt);
  lines.push(
    `Bill ${invoice.billNumber} • ${invoice.customerName}${dateTime ? ` • ${dateTime}` : ""}`,
  );
  if (invoice.voidInfo) {
    lines.push("*[VOIDED BILL]*");
  }
  lines.push("---");

  for (const item of invoice.items) {
    const variantSuffix =
      item.variants && item.variants.length > 0
        ? ` [${item.variants.join(", ")}]`
        : "";
    if (item.entryMode === "amount") {
      lines.push(
        `${item.productName}${variantSuffix} ${formatPaise(item.lineTotalPaise)} (about ${formatDerivedWeightLabel(item.quantity)} at ${formatRate(item.unitPricePaise, item.unit)})`,
      );
    } else {
      const qtyLabel = formatInvoiceQuantity(item.quantity, item.unit);
      lines.push(
        `${item.productName}${variantSuffix} (${qtyLabel}) • ${formatRate(item.unitPricePaise, item.unit)} — ${formatPaise(item.lineTotalPaise)}`,
      );
    }
  }

  lines.push("---");
  if (invoice.discountPaise > 0) {
    lines.push(`Subtotal: ${formatPaise(invoice.subtotalPaise)}`);
    lines.push(`Discount: -${formatPaise(invoice.discountPaise)}`);
  }
  lines.push(`*Total: ${formatPaise(invoice.totalPaise)}*`);
  lines.push(`Payment: ${formatPaymentMode(invoice.paymentMode)}`);

  if (invoice.duePaise > 0) {
    lines.push(`Paid: ${formatPaise(invoice.paidPaise)}`);
    lines.push(`Due this bill: ${formatPaise(invoice.duePaise)}`);
    if (
      invoice.customerBalancePaise !== undefined &&
      invoice.customerBalancePaise !== null
    ) {
      lines.push(`Balance due: ${formatPaise(invoice.customerBalancePaise)}`);
    }
  }

  const customNote = invoice.whatsappTemplate?.trim()
    ? renderTemplatePreview(invoice.whatsappTemplate, {
        customer: invoice.customerName.trim() || "Customer",
        store: invoice.storeName.trim() || "our shop",
        total: formatPaise(invoice.totalPaise),
        due: formatPaise(invoice.duePaise),
      })
    : "";

  if (customNote) {
    lines.push("");
    lines.push(customNote);
  }
  if (invoice.billFooter?.trim()) {
    lines.push("");
    lines.push(invoice.billFooter.trim());
  }

  return lines.join("\n");
}

export function buildWhatsAppInvoiceUrl(invoice: InvoiceData): string | null {
  if (!invoice.customerPhone) return null;
  const normalized = normalizeIndianPhone(invoice.customerPhone);
  if (!normalized) return null;

  const text = buildWhatsAppInvoiceText(invoice);
  return `https://wa.me/91${normalized}?text=${encodeURIComponent(text)}`;
}

