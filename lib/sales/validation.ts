import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { parseRupeesToPaise } from "@/lib/catalog/validation";
import {
  type PaymentMode,
  type ProductUnit,
} from "@/lib/format";
import { buildWhatsAppInvoiceUrl } from "@/lib/invoice/template";

export type { PaymentMode };
export type DiscountMode = "inr" | "pct";

export const saleItemInputSchema = z
  .object({
    productId: z.uuid("Invalid product."),
    entryMode: z.enum(["weight", "amount"]).optional().default("weight"),
    amountPaise: z
      .number()
      .int("Amount must be a whole number of paise.")
      .min(1000, "Minimum ₹10.")
      .max(100_000_000, "Amount is too large.")
      .optional(),
    quantity: z
      .number()
      .int("Quantity must be a whole number.")
      .min(1, "Quantity must be greater than zero.")
      .max(500_000, "Quantity is too large."),
    options: z
      .object({
        variants: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
        actual_weight_g: z.number().int().min(1).max(500_000).optional(),
      })
      .optional()
      .default({}),
  })
  .refine(
    (item) =>
      item.entryMode !== "amount" ||
      (item.amountPaise !== undefined && item.amountPaise >= 1000),
    {
      message: "Enter at least ₹10 for amount mode.",
      path: ["amountPaise"],
    },
  );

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
  storeAddress?: string;
  storePhone?: string;
  billHeader?: string;
  billNumber: string;
  createdAt?: string;
  staffName?: string;
  customerName: string;
  paymentMode?: PaymentMode;
  subtotalPaise?: number;
  discountPaise?: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  newBalancePaise: number | null;
  items: Array<{
    id?: string;
    productName: string;
    unit: ProductUnit;
    unitPricePaise?: number;
    entryMode?: "weight" | "amount";
    quantity: number;
    lineTotalPaise: number;
    variants?: string[];
  }>;
  whatsappTemplate?: string;
  billFooter: string;
};

export function buildWhatsAppBillUrl(input: WhatsAppBillInput): string | null {
  return buildWhatsAppInvoiceUrl({
    billNumber: input.billNumber,
    createdAt: input.createdAt ?? "",
    storeName: input.storeName,
    storeAddress: input.storeAddress,
    storePhone: input.storePhone,
    billHeader: input.billHeader,
    billFooter: input.billFooter,
    staffName: input.staffName ?? "Staff",
    customerName: input.customerName,
    customerPhone: input.phone,
    customerBalancePaise: input.newBalancePaise,
    paymentMode:
      input.paymentMode ?? (input.duePaise > 0 ? "credit" : "cash"),
    subtotalPaise: input.subtotalPaise ?? input.totalPaise,
    discountPaise: input.discountPaise ?? 0,
    totalPaise: input.totalPaise,
    paidPaise: input.paidPaise,
    duePaise: input.duePaise,
    whatsappTemplate: input.whatsappTemplate,
    items: input.items.map((item, index) => ({
      id: item.id ?? String(index),
      productName: item.productName,
      unit: item.unit,
      entryMode: item.entryMode,
      unitPricePaise:
        item.unitPricePaise ??
        (item.quantity > 0
          ? Math.round(
              (item.lineTotalPaise * (item.unit === "kg" ? 1000 : 1)) /
                item.quantity,
            )
          : item.lineTotalPaise),
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
      variants: item.variants,
    })),
  });
}

