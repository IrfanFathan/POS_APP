import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import {
  computeLineTotalPaise,
  formatGrams,
  formatPaise,
  formatTokenNumber,
  type OrderStatus,
  type PricingBasis,
  type ProductUnit,
} from "@/lib/format";
import { renderTemplatePreview } from "@/lib/reports/validation";
import { saleItemInputSchema } from "@/lib/sales/validation";

export const DEFAULT_ORDER_READY_TEMPLATE =
  "Hi {customer}, your order {token} at {store} is ready! Total: {total}. Please collect at the counter.";

export const ORDER_CANCEL_REASON_PRESETS = [
  "Customer left",
  "Wrong cut",
  "Out of stock",
  "Duplicate token",
] as const;

export const ORDER_STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const createOrderSchema = z.object({
  customerId: z.uuid("Invalid customer.").nullable().default(null),
  notes: z.string().trim().max(200, "Notes must be 200 characters or fewer.").default(""),
  discountPaise: z.number().int().min(0).max(100_000_000).default(0),
  idempotencyKey: z.uuid("Invalid request key.").optional(),
  items: z.array(saleItemInputSchema).min(1, "Add at least one item.").max(200),
});

export const updateOrderItemsSchema = z.object({
  expectedVersion: z.number().int().min(1),
  customerId: z.uuid("Invalid customer.").nullable().default(null),
  notes: z.string().trim().max(200, "Notes must be 200 characters or fewer.").default(""),
  discountPaise: z.number().int().min(0).max(100_000_000).default(0),
  items: z.array(saleItemInputSchema).min(1, "Add at least one item.").max(200),
});

export const updateOrderDetailsSchema = z.object({
  expectedVersion: z.number().int().min(1),
  customerId: z.uuid("Invalid customer.").nullable().default(null),
  notes: z.string().trim().max(200, "Notes must be 200 characters or fewer.").default(""),
  discountPaise: z.number().int().min(0).max(100_000_000).optional(),
});

export const orderWeightItemSchema = z.object({
  orderItemId: z.uuid("Invalid order item."),
  finalQuantity: z
    .number()
    .int("Weight/quantity must be a whole number.")
    .min(1, "Weight/quantity must be greater than zero.")
    .max(500_000, "Weight/quantity is too large.")
    .nullable(),
  plannedQuantity: z
    .number()
    .int("Weight/quantity must be a whole number.")
    .min(1, "Weight/quantity must be greater than zero.")
    .max(500_000, "Weight/quantity is too large.")
    .optional(),
});

export const updateOrderWeightsSchema = z.object({
  expectedVersion: z.number().int().min(1),
  weights: z.array(orderWeightItemSchema).min(1, "Enter at least one weight.").max(200),
});

export const transitionOrderStatusSchema = z.object({
  expectedVersion: z.number().int().min(1),
  toStatus: z.enum(["preparing", "ready"]),
});

export const completeOrderSchema = z.object({
  expectedVersion: z.number().int().min(1),
  customerId: z.uuid("Invalid customer.").nullable().default(null),
  paymentMode: z.enum(["cash", "upi", "credit", "split"]),
  discountPaise: z.number().int().min(0).max(100_000_000).default(0),
  paidPaise: z.number().int().min(0).max(100_000_000).default(0),
  completeRequestId: z.uuid("Invalid request key.").optional(),
});

export const cancelOrderSchema = z.object({
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .min(1, "Enter a reason to cancel this order.")
    .max(200, "Reason must be 200 characters or fewer."),
  isWaste: z.boolean().nullable().optional().default(null),
});

export function getBillableOrderItemQuantity(params: {
  pricingBasis: PricingBasis;
  plannedQuantity: number;
  finalQuantity: number | null;
}): number {
  if (params.pricingBasis === "live_weight") {
    return params.plannedQuantity;
  }
  return params.finalQuantity ?? params.plannedQuantity;
}

export function computeOrderItemLineTotalPaise(params: {
  unit: ProductUnit;
  unitPricePaise: number;
  pricingBasis: PricingBasis;
  entryMode?: "weight" | "amount";
  lineTotalPaise?: number;
  plannedQuantity: number;
  finalQuantity: number | null;
}): number {
  if (params.entryMode === "amount" && params.lineTotalPaise !== undefined) {
    return params.lineTotalPaise;
  }
  const billableQty = getBillableOrderItemQuantity(params);
  return computeLineTotalPaise(billableQty, params.unitPricePaise, params.unit);
}

export type WaitSeverity = "normal" | "slow" | "urgent";

export function classifyWaitMinutes(params: {
  createdAtIso: string;
  nowMs?: number;
  warnMinutes: number;
  urgentMinutes: number;
}): {
  minutes: number;
  severity: WaitSeverity;
  shortLabel: string;
  ariaLabel: string;
} {
  const createdMs = Date.parse(params.createdAtIso);
  const nowMs = params.nowMs ?? Date.now();
  const elapsedMs = Number.isNaN(createdMs) ? 0 : Math.max(0, nowMs - createdMs);
  const minutes = Math.floor(elapsedMs / 60_000);

  if (minutes >= params.urgentMinutes) {
    return {
      minutes,
      severity: "urgent",
      shortLabel: `${minutes}m • Urgent`,
      ariaLabel: `Waiting ${minutes} minutes, Urgent`,
    };
  }

  if (minutes >= params.warnMinutes) {
    return {
      minutes,
      severity: "slow",
      shortLabel: `${minutes}m • Slow`,
      ariaLabel: `Waiting ${minutes} minutes, Slow`,
    };
  }

  return {
    minutes,
    severity: "normal",
    shortLabel: `${minutes}m`,
    ariaLabel: `Waiting ${minutes} minutes`,
  };
}

export function buildWhatsAppOrderReadyUrl(input: {
  phone: string | null;
  storeName: string;
  tokenNo: number;
  customerName: string;
  totalPaise: number;
  readyTemplate?: string;
}): string | null {
  if (!input.phone) return null;
  const normalized = normalizeIndianPhone(input.phone);
  if (!normalized) return null;

  const tokenLabel = formatTokenNumber(input.tokenNo);
  const totalLabel = formatPaise(input.totalPaise);
  const customerLabel = input.customerName.trim() || "Customer";
  const storeLabel = input.storeName.trim() || "our shop";

  const template = input.readyTemplate?.trim() || DEFAULT_ORDER_READY_TEMPLATE;
  const rendered = renderTemplatePreview(
    template.replace(/\{token\}/g, tokenLabel),
    {
      customer: customerLabel,
      store: storeLabel,
      total: totalLabel,
      due: totalLabel,
    },
  );

  return `https://wa.me/91${normalized}?text=${encodeURIComponent(rendered)}`;
}

export function formatOrderItemQuantitiesSummary(item: {
  unit: ProductUnit;
  pricingBasis: PricingBasis;
  entryMode?: "weight" | "amount";
  lineTotalPaise?: number;
  plannedQuantity: number;
  finalQuantity: number | null;
}): string {
  const fmt = (qty: number) =>
    item.unit === "kg" ? formatGrams(qty) : `${qty} ${item.unit}`;

  if (item.entryMode === "amount") {
    const amountLabel =
      item.lineTotalPaise !== undefined ? `${formatPaise(item.lineTotalPaise)} • ` : "";
    if (item.finalQuantity === null) {
      return `${amountLabel}target ~${fmt(item.plannedQuantity)}`;
    }
    return `${amountLabel}weighed ${fmt(item.finalQuantity)} (target ~${fmt(item.plannedQuantity)})`;
  }

  if (item.finalQuantity === null) {
    return `${fmt(item.plannedQuantity)} planned`;
  }

  if (item.pricingBasis === "live_weight") {
    return `${fmt(item.plannedQuantity)} live → ${fmt(item.finalQuantity)} dressed`;
  }

  return `${fmt(item.finalQuantity)} final (planned ${fmt(item.plannedQuantity)})`;
}

