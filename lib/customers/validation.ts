import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { parseRupeesToPaise } from "@/lib/catalog/validation";
import { formatIstTime, formatPaise } from "@/lib/format";
import { renderTemplatePreview } from "@/lib/reports/validation";

export type LedgerEntryType = "debit" | "payment" | "reversal";
export type PaymentRecordMode = "cash" | "upi";

export const MAX_PAYMENT_PAISE = 100_000_000;
export const MAX_REMINDER_MESSAGE_LENGTH = 700;
export const uuidParamSchema = z.uuid();

export function parsePaymentRupeesToPaise(input: string): number | null {
  return parseRupeesToPaise(input, MAX_PAYMENT_PAISE);
}

export function generateRequestKey(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6]! & 0x0f) | 0x40;
      bytes[8] = (bytes[8]! & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  throw new Error("Secure random generator unavailable.");
}

export const updateCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter customer name.")
    .max(80, "Customer name is too long."),
  phone: z
    .string()
    .trim()
    .max(24, "Phone number is too long.")
    .optional()
    .default("")
    .refine(
      (value) => value === "" || normalizeIndianPhone(value) !== null,
      "Enter a valid 10-digit phone number.",
    ),
  notes: z
    .string()
    .trim()
    .max(300, "Notes must be 300 characters or fewer.")
    .optional()
    .default(""),
});

export const recordPaymentSchema = z.object({
  amountPaise: z
    .number()
    .int("Enter a valid payment amount.")
    .min(1, "Payment amount must be greater than zero.")
    .max(MAX_PAYMENT_PAISE, "Payment amount cannot exceed ₹10,00,000."),
  paymentMode: z.enum(["cash", "upi"]),
  note: z
    .string()
    .trim()
    .max(200, "Note must be 200 characters or fewer.")
    .optional()
    .default(""),
  idempotencyKey: z.uuid("Invalid request key.").optional(),
});

export function sortAndSummarizeCustomers<
  T extends { name: string; balancePaise: number },
>(list: T[]): {
  sorted: T[];
  totalDuePaise: number;
  dueCustomerCount: number;
} {
  const sorted = [...list].sort((a, b) => {
    if (b.balancePaise !== a.balancePaise) {
      return b.balancePaise - a.balancePaise;
    }
    return a.name.localeCompare(b.name, "en-IN");
  });

  let totalDuePaise = 0;
  let dueCustomerCount = 0;
  for (const c of sorted) {
    if (c.balancePaise > 0) {
      totalDuePaise += c.balancePaise;
      dueCustomerCount += 1;
    }
  }

  return { sorted, totalDuePaise, dueCustomerCount };
}

export function buildDefaultReminderMessage(params: {
  customerName: string;
  storeName: string;
  balancePaise: number;
  reminderTemplate?: string;
  billFooter?: string;
}): string {
  const name = params.customerName.trim() || "Customer";
  const store = params.storeName.trim() || "our shop";
  const dueText = formatPaise(Math.abs(params.balancePaise));

  let body: string;
  if (params.balancePaise > 0) {
    const customTemplate = params.reminderTemplate?.trim() ?? "";
    body = customTemplate
      ? renderTemplatePreview(customTemplate, {
          customer: name,
          store,
          total: dueText,
          due: dueText,
        })
      : `Hello ${name}, your pending balance at ${store} is ${dueText}. Please pay via UPI or Cash at your convenience. Thank you!`;
  } else {
    body = `Hello ${name}, thank you for shopping at ${store}. Your account balance is currently ${dueText}${params.balancePaise < 0 ? " advance" : " (paid up)"}.`;
  }

  const footer = params.billFooter?.trim() ?? "";
  const full = footer ? `${body}\n\n${footer}` : body;
  const codePoints = Array.from(full);
  return codePoints.length > MAX_REMINDER_MESSAGE_LENGTH
    ? codePoints.slice(0, MAX_REMINDER_MESSAGE_LENGTH).join("")
    : full;
}

export function buildWhatsAppReminderUrl(
  phone: string | null,
  message: string,
): string | null {
  if (!phone) return null;
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return null;
  const text = message.trim();
  if (!text || text.length > MAX_REMINDER_MESSAGE_LENGTH) return null;
  return `https://wa.me/91${normalized}?text=${encodeURIComponent(text)}`;
}

export type RecomputeLedgerRow = {
  entryType: LedgerEntryType;
  amountPaise: number;
};

/**
 * Recomputes customer balance strictly from append-only ledger rows:
 * debits increase what the customer owes; payments and reversals reduce it.
 * Negative result indicates an advance (customer overpaid).
 */
export function recomputeBalanceFromLedger(
  entries: RecomputeLedgerRow[],
): number {
  let balance = 0;
  for (const entry of entries) {
    if (entry.entryType === "debit") {
      balance += entry.amountPaise;
    } else if (
      entry.entryType === "payment" ||
      entry.entryType === "reversal"
    ) {
      balance -= entry.amountPaise;
    }
  }
  return balance;
}

export function formatDisplayPhone(phone: string | null): string | null {
  if (!phone) return null;
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  return `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}`;
}

export function normalizePhoneSearchDigits(query: string): string {
  const digits = query.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length > 2) {
    return digits.slice(2);
  }
  if (digits.startsWith("0") && digits.length > 1) {
    return digits.slice(1);
  }
  return digits;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const IST_DAY_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Kolkata",
});

export { formatIstTime };

export function getIstDateGroupLabel(
  isoDate: string,
  now: Date = new Date(),
): { key: string; label: string } {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return { key: "unknown", label: "Earlier" };
  }
  const key = IST_DAY_KEY_FORMATTER.format(date);
  const todayKey = IST_DAY_KEY_FORMATTER.format(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = IST_DAY_KEY_FORMATTER.format(yesterday);

  if (key === todayKey) return { key, label: "Today" };
  if (key === yesterdayKey) return { key, label: "Yesterday" };
  return { key, label: IST_DATE_FORMATTER.format(date) };
}
