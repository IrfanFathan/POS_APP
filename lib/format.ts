export type ProductUnit = "kg" | "piece" | "pack";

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
