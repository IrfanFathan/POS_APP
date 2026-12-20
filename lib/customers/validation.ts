import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { formatPaise } from "@/lib/format";

export type LedgerEntryType = "debit" | "payment" | "reversal";
export type PaymentRecordMode = "cash" | "upi";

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
    .max(100_000_000, "Payment amount is too large."),
  paymentMode: z.enum(["cash", "upi"]),
  note: z
    .string()
    .trim()
    .max(200, "Note must be 200 characters or fewer.")
    .optional()
    .default(""),
  idempotencyKey: z.uuid("Invalid request key.").optional(),
});

export function buildDefaultReminderMessage(params: {
  customerName: string;
  storeName: string;
  balancePaise: number;
}): string {
  const name = params.customerName.trim() || "Customer";
  const store = params.storeName.trim() || "our shop";
  if (params.balancePaise > 0) {
    return `Hello ${name}, your pending balance at ${store} is ${formatPaise(params.balancePaise)}. Please pay via UPI or Cash at your convenience. Thank you!`;
  }
  return `Hello ${name}, thank you for shopping at ${store}. Your account balance is currently ${formatPaise(Math.abs(params.balancePaise))}${params.balancePaise < 0 ? " advance" : " (paid up)"}.`;
}

export function buildWhatsAppReminderUrl(
  phone: string | null,
  message: string,
): string | null {
  if (!phone) return null;
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return null;
  const text = message.trim();
  if (!text) return null;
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

const IST_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

export function formatIstTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return IST_TIME_FORMATTER.format(date).toUpperCase();
}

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

