import { z } from "zod";
import {
  formatPaise,
  PAYMENT_MODE_LABELS,
  type PaymentMode,
} from "@/lib/format";

export type ReportRangeKey = "today" | "7d" | "30d" | "custom";

export const SALE_MODE_LABELS: Readonly<Record<PaymentMode, string>> =
  PAYMENT_MODE_LABELS;

export const VOID_REASON_PRESETS = [
  "Wrong item",
  "Wrong weight",
  "Customer cancelled",
  "Duplicate bill",
] as const;

export const voidSaleSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Enter a reason to void this sale.")
    .max(200, "Reason must be 200 characters or fewer."),
});

export const whatsappSettingsSchema = z.object({
  billFooter: z
    .string()
    .trim()
    .max(160, "Bill footer must be 160 characters or fewer."),
  whatsappTemplate: z
    .string()
    .trim()
    .max(500, "Thank-you template must be 500 characters or fewer."),
  whatsappReminderTemplate: z
    .string()
    .trim()
    .max(500, "Reminder template must be 500 characters or fewer."),
  whatsappReadyTemplate: z
    .string()
    .trim()
    .max(500, "Order-ready template must be 500 characters or fewer.")
    .optional()
    .default(""),
  whatsappAskBeforeSend: z.boolean(),
});

export const DEFAULT_THANK_YOU_TEMPLATE =
  "Thank you {customer} for shopping at {store}! Your bill total is {total}.";
export const DEFAULT_REMINDER_TEMPLATE =
  "Hello {customer}, friendly reminder from {store}. Your pending balance is {due}. Please pay via UPI or Cash at your convenience.";

export function renderTemplatePreview(
  template: string,
  values: {
    customer: string;
    store: string;
    total: string;
    due: string;
  },
): string {
  const safe = template.trim();
  if (!safe) return "";
  return safe.replace(/\{(customer|store|total|due)\}/g, (_, key: string) => {
    switch (key) {
      case "customer":
        return values.customer;
      case "store":
        return values.store;
      case "total":
        return values.total;
      case "due":
        return values.due;
      default:
        return "";
    }
  });
}

const IST_DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Kolkata",
});

function isValidIsoDateOnly(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return false;
  // Reject calendar rollovers such as 2026-02-31
  return IST_DAY_KEY.format(parsed) === value;
}

/**
 * Resolves a report date range in IST (+05:30) as [startIso, endExclusiveIso].
 * Defaults safely to "today" on missing/invalid inputs.
 */
export function resolveIstDateRange(params: {
  range?: string;
  start?: string;
  end?: string;
  now?: Date;
}): {
  range: ReportRangeKey;
  startDate: string;
  endDate: string;
  startAtIso: string;
  endAtIso: string;
  label: string;
} {
  const now = params.now ?? new Date();
  const todayStr = IST_DAY_KEY.format(now);
  const rawRange = params.range ?? "today";
  let range: ReportRangeKey =
    rawRange === "7d" || rawRange === "30d" || rawRange === "custom"
      ? rawRange
      : "today";

  let startDate = todayStr;
  let endDate = todayStr;
  let customValid = false;

  if (range === "7d") {
    const startObj = new Date(
      new Date(`${todayStr}T00:00:00+05:30`).getTime() - 6 * 86_400_000,
    );
    startDate = IST_DAY_KEY.format(startObj);
  } else if (range === "30d") {
    const startObj = new Date(
      new Date(`${todayStr}T00:00:00+05:30`).getTime() - 29 * 86_400_000,
    );
    startDate = IST_DAY_KEY.format(startObj);
  } else if (range === "custom") {
    if (isValidIsoDateOnly(params.start) && isValidIsoDateOnly(params.end)) {
      customValid = true;
      if (params.start <= params.end) {
        startDate = params.start;
        endDate = params.end;
      } else {
        startDate = params.end;
        endDate = params.start;
      }
    } else {
      range = "today";
    }
  }

  const startMs = new Date(`${startDate}T00:00:00+05:30`).getTime();
  const endInclusiveMs = new Date(`${endDate}T00:00:00+05:30`).getTime();
  // Cap custom ranges to 366 days to prevent runaway queries
  const maxEndMs = startMs + 365 * 86_400_000;
  const clampedEndMs = Math.min(endInclusiveMs, maxEndMs);
  const clampedEndDate = IST_DAY_KEY.format(new Date(clampedEndMs));
  const endExclusiveMs = clampedEndMs + 86_400_000;

  let label = "Today";
  if (range === "7d") label = "Last 7 days";
  else if (range === "30d") label = "Last 30 days";
  else if (range === "custom" && customValid) {
    label = `${startDate} to ${clampedEndDate}`;
  }

  return {
    range,
    startDate,
    endDate: clampedEndDate,
    startAtIso: new Date(startMs).toISOString(),
    endAtIso: new Date(endExclusiveMs).toISOString(),
    label,
  };
}

/**
 * Neutralizes CSV formula injection for spreadsheet apps (Excel/Sheets/Calc)
 * and applies strict RFC 4180 quoting.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[\s\r\n]*[=+\-@]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`;
  }
  return neutralized;
}

export type CsvSaleRow = {
  billNumber: string;
  createdAt: string;
  staffName: string;
  customerName: string;
  paymentMode: string;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  voided: boolean;
  voidReason: string;
};

const IST_CSV_TIME = new Intl.DateTimeFormat("en-IN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

export function buildSalesCsv(rows: CsvSaleRow[]): string {
  const header = [
    "Bill #",
    "Date & Time (IST)",
    "Staff",
    "Customer",
    "Mode",
    "Subtotal",
    "Discount",
    "Total",
    "Paid",
    "Due",
    "Status",
    "Void Reason",
  ].join(",");

  const lines = rows.map((row) => {
    const dt = new Date(row.createdAt);
    const istStr = Number.isNaN(dt.getTime())
      ? row.createdAt
      : IST_CSV_TIME.format(dt);
    return [
      escapeCsvCell(row.billNumber),
      escapeCsvCell(istStr),
      escapeCsvCell(row.staffName),
      escapeCsvCell(row.customerName),
      escapeCsvCell(row.paymentMode.toUpperCase()),
      escapeCsvCell(formatPaise(row.subtotalPaise)),
      escapeCsvCell(formatPaise(row.discountPaise)),
      escapeCsvCell(formatPaise(row.totalPaise)),
      escapeCsvCell(formatPaise(row.paidPaise)),
      escapeCsvCell(formatPaise(row.duePaise)),
      escapeCsvCell(row.voided ? "VOIDED" : "ACTIVE"),
      escapeCsvCell(row.voidReason),
    ].join(",");
  });

  // Prefix UTF-8 BOM so Excel renders Malayalam text and rupee symbols accurately
  return `\uFEFF${[header, ...lines].join("\r\n")}\r\n`;
}
