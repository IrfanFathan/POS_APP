export type ProductUnit = "kg" | "piece" | "pack";
export type SaleEntryMode = "weight" | "amount";
export type PaymentMode = "cash" | "upi" | "credit" | "split";

/** Single shared app minimum amount for quick-amount presets and Amount entry mode (₹10 = 1,000 paise). */
export const MIN_AMOUNT_ENTRY_PAISE = 1000;
export type OrderStatus =
  | "new"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";
export type PricingBasis = "final_weight" | "live_weight";

const wholeRupeeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const kgFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer.`);
  }
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer.`);
  }
}

function assertExhaustive(value: never): never {
  throw new RangeError(`Unsupported product unit: ${String(value)}`);
}

export function formatPaise(paise: number): string {
  assertSafeInteger(paise, "paise");

  const sign = paise < 0 ? "-" : "";
  const absPaise = Math.abs(paise);
  const wholeRupees = Math.trunc(absPaise / 100);
  const remainderPaise = absPaise % 100;
  const formattedWhole = wholeRupeeFormatter.format(wholeRupees);

  if (remainderPaise === 0) {
    return `${sign}${formattedWhole}`;
  }

  return `${sign}${formattedWhole}.${String(remainderPaise).padStart(2, "0")}`;
}

export function formatRate(paise: number, unit: ProductUnit): string {
  return `${formatPaise(paise)}/${unit}`;
}

export function formatGrams(grams: number): string {
  assertNonNegativeInteger(grams, "grams");

  if (grams < 1000) {
    return `${grams}g`;
  }

  return `${kgFormatter.format(grams / 1000)} kg`;
}

export const PAYMENT_MODE_LABELS: Readonly<Record<PaymentMode, string>> = {
  cash: "Cash",
  upi: "UPI",
  credit: "Credit",
  split: "Split",
};

const IST_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

/** Format a payment mode code cleanly without CSS capitalize distortion. */
export function formatPaymentMode(mode: string): string {
  return (
    (PAYMENT_MODE_LABELS as Record<string, string | undefined>)[
      mode.toLowerCase()
    ] ?? mode
  );
}

/** Format an ISO timestamp in IST with uppercase AM/PM (e.g. "11:05 AM"). */
export function formatIstTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return IST_TIME_FORMATTER.format(date).toUpperCase();
}

/** Format a positive integer per-store bill counter as B-000123. */
export function formatBillNumber(billNo: number): string {
  if (!Number.isSafeInteger(billNo) || billNo <= 0) {
    throw new RangeError("billNo must be a positive safe integer.");
  }
  return `B-${String(billNo).padStart(6, "0")}`;
}

/** Format a positive integer daily per-store token counter as T-1, T-12, etc. */
export function formatTokenNumber(tokenNo: number): string {
  if (!Number.isSafeInteger(tokenNo) || tokenNo <= 0) {
    throw new RangeError("tokenNo must be a positive safe integer.");
  }
  return `T-${tokenNo}`;
}

export function computeLineTotalPaise(
  quantity: number,
  unitPricePaise: number,
  unit: ProductUnit,
): number {
  assertNonNegativeInteger(quantity, "quantity");
  assertNonNegativeInteger(unitPricePaise, "unitPricePaise");

  switch (unit) {
    case "kg": {
      const product = quantity * unitPricePaise;
      assertSafeInteger(product, "lineTotalProduct");
      return Math.round(product / 1000);
    }
    case "piece":
    case "pack": {
      const total = quantity * unitPricePaise;
      assertSafeInteger(total, "lineTotalPaise");
      return total;
    }
    default:
      return assertExhaustive(unit);
  }
}

/**
 * Derive weight in whole grams from a requested monetary amount in paise and
 * a per-kg price in paise, matching the Postgres derive_grams_from_amount_paise rule.
 */
export function deriveGramsFromAmountPaise(
  amountPaise: number,
  unitPricePaise: number,
): number {
  assertNonNegativeInteger(amountPaise, "amountPaise");
  assertNonNegativeInteger(unitPricePaise, "unitPricePaise");

  if (unitPricePaise <= 0) {
    throw new RangeError("unitPricePaise must be greater than zero.");
  }
  if (amountPaise <= 0) {
    throw new RangeError("amountPaise must be greater than zero.");
  }

  const product = amountPaise * 1000;
  assertSafeInteger(product, "derivedGramsNumerator");
  const grams = Math.round(product / unitPricePaise);
  if (grams < 1) {
    throw new RangeError("Amount is too small to buy 1 g at this price.");
  }
  return grams;
}
