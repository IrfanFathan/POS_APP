import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { parseRupeesToPaise } from "@/lib/catalog/validation";
import {
  formatGrams,
  formatPaise,
  type PaymentMode,
  type ProductUnit,
} from "@/lib/format";
import { renderTemplatePreview } from "@/lib/reports/validation";

export type { PaymentMode };
export type DiscountMode = "inr" | "pct";

export const saleItemInputSchema = z.object({
  productId: z.uuid("Invalid product."),
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be greater than zero.")
    .max(500_000, "Quantity is too large."),
  options: z
    .object({
      variants: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    })
    .optional()
    .default({}),
});

export const createSaleSchema = z.object({
  customerId: z.uuid("Invalid customer.").nullable().default(null),
  paymentMode: z.enum(["cash", "upi", "credit", "split"]),
  discountPaise: z.number().int().min(0).max(100_000_000).default(0),
  paidPaise: z.number().int().min(0).max(100_000_000).default(0),
  idempotencyKey: z.uuid("Invalid request key.").optional(),
  items: z.array(saleItemInputSchema).min(1, "Add at least one item.").max(200),
});

export const createCustomerQuickSchema = z.object({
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
});

export function computeDiscountPaise(
  subtotalPaise: number,
  rawInput: string,
  mode: DiscountMode,
): number {
  const safeSubtotal = Math.max(0, Math.trunc(subtotalPaise));
  const trimmed = rawInput.trim();
  if (!trimmed || safeSubtotal === 0) return 0;

  if (mode === "inr") {
    const parsed = parseRupeesToPaise(trimmed);
    if (parsed === null) return 0;
    return Math.min(safeSubtotal, parsed);
  }

  // Percentage mode: integer basis points (0..100%)
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return 0;
  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (!wholePart) return 0;
  const bps =
    Number.parseInt(wholePart, 10) * 100 +
    Number.parseInt(fracPart.padEnd(2, "0"), 10);
  if (!Number.isSafeInteger(bps) || bps <= 0) return 0;
  const clampedBps = Math.min(10_000, bps);
  return Math.min(safeSubtotal, Math.round((safeSubtotal * clampedBps) / 10_000));
}

export type WhatsAppBillInput = {
  phone: string | null;
  storeName: string;
  billNumber: string;
  customerName: string;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  newBalancePaise: number | null;
  items: Array<{
    productName: string;
    unit: ProductUnit;
    quantity: number;
    lineTotalPaise: number;
  }>;
  whatsappTemplate?: string;
  billFooter: string;
};

export function buildWhatsAppBillUrl(input: WhatsAppBillInput): string | null {
  if (!input.phone) return null;
  const normalized = normalizeIndianPhone(input.phone);
  if (!normalized) return null;

  const lines: string[] = [
    `*${input.storeName}*`,
    `Bill ${input.billNumber} • ${input.customerName}`,
    "---",
  ];

  for (const item of input.items) {
    const qtyLabel =
      item.unit === "kg"
        ? formatGrams(item.quantity)
        : `${item.quantity} ${item.unit}`;
    lines.push(`${item.productName} (${qtyLabel}) — ${formatPaise(item.lineTotalPaise)}`);
  }

  lines.push("---");
  lines.push(`*Total: ${formatPaise(input.totalPaise)}*`);
  if (input.duePaise > 0) {
    lines.push(`Paid: ${formatPaise(input.paidPaise)}`);
    lines.push(`Due this bill: ${formatPaise(input.duePaise)}`);
    if (input.newBalancePaise !== null) {
      lines.push(`Balance due: ${formatPaise(input.newBalancePaise)}`);
    }
  }
  const customNote = input.whatsappTemplate?.trim()
    ? renderTemplatePreview(input.whatsappTemplate, {
        customer: input.customerName.trim() || "Customer",
        store: input.storeName.trim() || "our shop",
        total: formatPaise(input.totalPaise),
        due: formatPaise(input.duePaise),
      })
    : "";
  if (customNote) {
    lines.push("");
    lines.push(customNote);
  }
  if (input.billFooter.trim()) {
    lines.push("");
    lines.push(input.billFooter.trim());
  }

  const encoded = encodeURIComponent(lines.join("\n"));
  return `https://wa.me/91${normalized}?text=${encoded}`;
}

