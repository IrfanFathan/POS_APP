"use client";

import { AlertCircle } from "lucide-react";
import { useId, useState } from "react";
import {
  BottomSheet,
  Button,
  Chip,
  NumberPad,
  SegmentedControl,
} from "@/components/ui";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
import { cn } from "@/lib/cn";
import {
  computeLineTotalPaise,
  deriveGramsFromAmountPaise,
  formatGrams,
  formatPaise,
  formatRate,
  MIN_AMOUNT_ENTRY_PAISE,
  type SaleEntryMode,
} from "@/lib/format";
import { formatDerivedWeightLabel } from "@/lib/invoice/template";
import type { SellProduct } from "@/lib/sales/queries";
import {
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
} from "@/lib/store/validation";

export type LastProductEntry = {
  entryMode: SaleEntryMode;
  quantity: number;
  amountPaise?: number;
};

export type CartItemDraft = {
  id: string;
  productId: string;
  productName: string;
  unit: SellProduct["unit"];
  unitPricePaise: number;
  imageUrl: string | null;
  availableVariants: string[];
  entryMode?: SaleEntryMode;
  amountPaise?: number;
  quantity: number; // grams for kg (derived if entryMode === 'amount'), count for piece/pack
  variants: string[];
};

export function getCartItemLineTotalPaise(item: {
  entryMode?: SaleEntryMode;
  amountPaise?: number;
  quantity: number;
  unitPricePaise: number;
  unit: SellProduct["unit"];
}): number {
  if (item.entryMode === "amount" && item.amountPaise !== undefined) {
    return item.amountPaise;
  }
  return computeLineTotalPaise(item.quantity, item.unitPricePaise, item.unit);
}

type Props = {
  isOpen: boolean;
  product: SellProduct | null;
  editingItem?: CartItemDraft | null;
  lastQuantity?: number | null;
  lastEntry?: LastProductEntry | null;
  existingInCartLabel?: string | null;
  onClose: () => void;
  onConfirm: (item: CartItemDraft) => void;
};

type WeightUnit = "kg" | "g";

const MAX_QUANTITY = 500_000;
const MAX_AMOUNT_PAISE = 100_000_000;

function parseRawQuantityToInt(
  rawValue: string,
  productUnit: SellProduct["unit"],
  weightUnit: WeightUnit,
): number {
  const trimmed = rawValue.trim();
  if (!trimmed) return 0;

  if (productUnit === "kg" && weightUnit === "kg") {
    if (!/^\d*(?:\.\d{0,3})?$/.test(trimmed)) return 0;
    const [whole = "0", frac = ""] = trimmed.split(".");
    const w = whole ? Number.parseInt(whole, 10) : 0;
    const g = frac ? Number.parseInt(frac.padEnd(3, "0"), 10) : 0;
    return w * 1000 + g;
  }

  if (!/^\d+$/.test(trimmed)) return 0;
  return Number.parseInt(trimmed, 10);
}

function parseWholeRupeesToPaise(rawRupees: string): number {
  const trimmed = rawRupees.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return 0;
  const rupees = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(rupees) || rupees <= 0) return 0;
  return rupees * 100;
}

function gramsToDisplay(grams: number, weightUnit: WeightUnit): string {
  if (grams <= 0) return "";
  if (weightUnit === "g") return String(grams);
  const whole = Math.trunc(grams / 1000);
  const rem = grams % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, "0").replace(/0+$/, "")}`;
}

function formatLastEntryLabel(
  entry: LastProductEntry,
  unit: SellProduct["unit"],
): string {
  if (entry.entryMode === "amount" && entry.amountPaise !== undefined) {
    return `Last: ${formatPaise(entry.amountPaise)}`;
  }
  return unit === "kg"
    ? `Last: ${formatGrams(entry.quantity)}`
    : `Last: ${entry.quantity} ${unit}`;
}

function sanitizeLastEntry(
  canUseAmountMode: boolean,
  lastEntry?: LastProductEntry | null,
  lastQuantity?: number | null,
): LastProductEntry | null {
  if (lastEntry) {
    if (lastEntry.entryMode === "amount") {
      if (
        canUseAmountMode &&
        lastEntry.amountPaise !== undefined &&
        Number.isSafeInteger(lastEntry.amountPaise) &&
        lastEntry.amountPaise >= MIN_AMOUNT_ENTRY_PAISE &&
        lastEntry.amountPaise <= MAX_AMOUNT_PAISE &&
        lastEntry.amountPaise % 100 === 0
      ) {
        return lastEntry;
      }
      return null;
    }
    if (
      Number.isSafeInteger(lastEntry.quantity) &&
      lastEntry.quantity > 0 &&
      lastEntry.quantity <= MAX_QUANTITY
    ) {
      return { entryMode: "weight", quantity: lastEntry.quantity };
    }
    return null;
  }

  if (
    lastQuantity != null &&
    Number.isSafeInteger(lastQuantity) &&
    lastQuantity > 0 &&
    lastQuantity <= MAX_QUANTITY
  ) {
    return { entryMode: "weight", quantity: lastQuantity };
  }
  return null;
}

export function WeightEntrySheet({
  isOpen,
  product,
  editingItem,
  lastQuantity = null,
  lastEntry = null,
  existingInCartLabel = null,
  onClose,
  onConfirm,
}: Props) {
  return product ? (
    <WeightEntrySheetInner
      key={`${product.id}:${editingItem?.id ?? "new"}:${isOpen ? "open" : "closed"}`}
      isOpen={isOpen}
      product={product}
      editingItem={editingItem ?? null}
      lastQuantity={lastQuantity ?? null}
      lastEntry={lastEntry ?? null}
      existingInCartLabel={existingInCartLabel}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  ) : null;
}

function WeightEntrySheetInner({
  isOpen,
  product,
  editingItem,
  lastQuantity,
  lastEntry,
  existingInCartLabel,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  product: SellProduct;
  editingItem: CartItemDraft | null;
  lastQuantity: number | null;
  lastEntry: LastProductEntry | null;
  existingInCartLabel?: string | null;
  onClose: () => void;
  onConfirm: (item: CartItemDraft) => void;
}) {
  const formId = useId();
  const emptyHintId = useId();
  const amountDisabledHintId = useId();
  const isKg = product.unit === "kg";
  const canUseAmountMode = isKg && product.pricePaise > 0;
  const initialMode: SaleEntryMode =
    canUseAmountMode && editingItem?.entryMode === "amount"
      ? "amount"
      : "weight";

  const [entryMode, setEntryMode] = useState<SaleEntryMode>(initialMode);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [rawValue, setRawValue] = useState<string>(() => {
    if (editingItem) {
      if (initialMode === "amount" && editingItem.amountPaise) {
        return String(Math.trunc(editingItem.amountPaise / 100));
      }
      return isKg
        ? gramsToDisplay(editingItem.quantity, "kg")
        : String(editingItem.quantity);
    }
    return isKg ? "" : "1";
  });
  const [selectedVariants, setSelectedVariants] = useState<string[]>(
    editingItem?.variants ?? [],
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  const isAmountMode = isKg && entryMode === "amount";
  const quantityInt = isAmountMode
    ? 0
    : parseRawQuantityToInt(rawValue, product.unit, weightUnit);

  const enteredAmountPaise = isAmountMode
    ? parseWholeRupeesToPaise(rawValue)
    : 0;

  let derivedAmountGrams = 0;
  let amountBelowMinimum = false;
  let amountHardError: string | null = null;
  if (isAmountMode && enteredAmountPaise > 0) {
    if (enteredAmountPaise < MIN_AMOUNT_ENTRY_PAISE) {
      amountBelowMinimum = true;
    } else if (product.pricePaise <= 0) {
      amountHardError = "Set a positive price before billing by amount";
    } else {
      try {
        const g = deriveGramsFromAmountPaise(
          enteredAmountPaise,
          product.pricePaise,
        );
        if (g > MAX_QUANTITY) {
          amountHardError = "Weight exceeds 500 kg maximum";
        } else {
          derivedAmountGrams = g;
        }
      } catch {
        amountHardError = "Amount too small to buy 1 g";
      }
    }
  }

  const resolvedQuantity = isAmountMode ? derivedAmountGrams : quantityInt;
  const lineTotalPaise = isAmountMode
    ? enteredAmountPaise > 0 && !amountBelowMinimum && !amountHardError
      ? enteredAmountPaise
      : 0
    : quantityInt > 0
      ? computeLineTotalPaise(quantityInt, product.pricePaise, product.unit)
      : 0;

  const isEmpty = isAmountMode
    ? enteredAmountPaise <= 0 || amountBelowMinimum || Boolean(amountHardError)
    : quantityInt <= 0;

  const showEmptyError =
    !amountBelowMinimum && !amountHardError && hasInteracted && rawValue === "" && isEmpty;
  const alertText = amountHardError
    ? amountHardError
    : showEmptyError
      ? isAmountMode
        ? `Enter at least ${formatPaise(MIN_AMOUNT_ENTRY_PAISE)}`
        : isKg
          ? "Enter a weight"
          : "Enter a quantity"
      : null;

  const hasValidImg = Boolean(
    product.imageUrl && failedUrl !== product.imageUrl,
  );
  const imgSrc = hasValidImg ? product.imageUrl! : PRODUCT_IMAGE_PLACEHOLDER;

  function handleEntryModeSwitch(nextMode: SaleEntryMode) {
    if (nextMode === entryMode) return;
    setEntryMode(nextMode);
    setHasInteracted(false);
    setRawValue("");
  }

  function handleDigit(digit: string) {
    setHasInteracted(true);
    setRawValue((prev) => {
      if (isAmountMode) {
        if (prev.length >= 6) return prev;
        if (prev === "" && digit === "0") return "";
        if (prev === "0") return digit === "0" ? "" : digit;
        return `${prev}${digit}`;
      }
      if (prev.length >= 6) return prev;
      if (prev === "0") return digit;
      if (isKg && weightUnit === "kg" && prev.includes(".")) {
        const [, frac = ""] = prev.split(".");
        if (frac.length >= 3) return prev;
      }
      return `${prev}${digit}`;
    });
  }

  function handleDecimal() {
    if (isAmountMode || !isKg || weightUnit !== "kg") return;
    setHasInteracted(true);
    setRawValue((prev) => {
      if (prev.includes(".")) return prev;
      return prev === "" ? "0." : `${prev}.`;
    });
  }

  function handleBackspace() {
    setHasInteracted(true);
    setRawValue((prev) => prev.slice(0, -1));
  }

  function handleWeightUnitSwitch(nextUnit: WeightUnit) {
    if (nextUnit === weightUnit) return;
    const currentGrams = parseRawQuantityToInt(rawValue, "kg", weightUnit);
    setWeightUnit(nextUnit);
    setRawValue(gramsToDisplay(currentGrams, nextUnit));
  }

  function toggleVariant(variant: string) {
    setSelectedVariants((prev) =>
      prev.includes(variant)
        ? prev.filter((item) => item !== variant)
        : [...prev, variant],
    );
  }

  function handleAdd() {
    if (isEmpty || resolvedQuantity <= 0) {
      setHasInteracted(true);
      return;
    }

    onConfirm({
      id: editingItem?.id ?? crypto.randomUUID(),
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      unitPricePaise: product.pricePaise,
      imageUrl: product.imageUrl,
      availableVariants: product.variants,
      entryMode: isAmountMode ? "amount" : "weight",
      ...(isAmountMode ? { amountPaise: enteredAmountPaise } : {}),
      quantity: resolvedQuantity,
      variants: selectedVariants,
    });
  }

  const validLastEntry = sanitizeLastEntry(canUseAmountMode, lastEntry, lastQuantity);
  const quickWeights =
    product.quickWeightsG !== undefined
      ? product.quickWeightsG
      : [...STORE_DEFAULT_QUICK_WEIGHTS_G];
  const quickAmounts =
    product.quickAmountsPaise !== undefined
      ? product.quickAmountsPaise
      : [...STORE_DEFAULT_QUICK_AMOUNTS_PAISE];
  const quickCounts =
    product.quickCounts !== undefined
      ? product.quickCounts
      : [...STORE_DEFAULT_QUICK_COUNTS];

  const isLastSelected =
    validLastEntry !== null &&
    (validLastEntry.entryMode === "amount"
      ? isAmountMode && enteredAmountPaise === validLastEntry.amountPaise
      : !isAmountMode && quantityInt === validLastEntry.quantity);
  const lastCrossesMode =
    validLastEntry !== null &&
    ((isAmountMode && validLastEntry.entryMode === "weight") ||
      (!isAmountMode && validLastEntry.entryMode === "amount"));

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      compact
      size="lg"
      title={product.name}
      subtitle={`${formatRate(product.pricePaise, product.unit)}${
        !editingItem && existingInCartLabel
          ? ` • In cart: ${existingInCartLabel}`
          : ""
      }`}
      subtitleClassName="text-primary-active"
      headerExtra={
        <img
          src={imgSrc}
          alt=""
          width={40}
          height={40}
          onError={() => {
            if (product.imageUrl) setFailedUrl(product.imageUrl);
          }}
          className={cn(
            "h-10 w-10 shrink-0 rounded-button border border-outline-variant bg-surface-container",
            hasValidImg ? "object-cover" : "object-contain p-1",
          )}
        />
      }
      pinnedSubheader={
        <div className="flex flex-col gap-1">
          {isKg && (
            <div className="flex flex-col gap-0.5">
              <SegmentedControl
                label="Entry mode"
                value={entryMode}
                onChange={handleEntryModeSwitch}
                ariaDescribedBy={!canUseAmountMode ? amountDisabledHintId : undefined}
                options={[
                  { value: "weight", label: "Weight" },
                  {
                    value: "amount",
                    label: "Amount (₹)",
                    disabled: !canUseAmountMode,
                  },
                ]}
              />
              {!canUseAmountMode && (
                <p
                  id={amountDisabledHintId}
                  className="text-label-sm text-on-surface-variant"
                >
                  Set a price per kg to bill by amount
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-sm rounded-card border border-outline-variant bg-surface-container-low px-md py-0.5">
            <div className="flex min-w-0 flex-col">
              <div
                className="flex items-baseline gap-xs tabular-nums"
                aria-live={!isAmountMode ? "polite" : undefined}
                aria-atomic={!isAmountMode ? "true" : undefined}
              >
                {isAmountMode ? (
                  <>
                    <span className="text-title-md text-on-surface-variant">₹</span>
                    <span
                      data-testid="quantity-display"
                      className="text-headline-lg text-on-surface"
                    >
                      {rawValue || "0"}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      data-testid="quantity-display"
                      className="text-headline-lg text-on-surface"
                    >
                      {rawValue || "0"}
                    </span>
                    <span className="text-title-md text-on-surface-variant">
                      {isKg ? weightUnit : product.unit}
                    </span>
                  </>
                )}
              </div>

              {isAmountMode && (
                <span
                  data-testid="derived-quantity-live"
                  aria-live="polite"
                  className="text-label-sm font-medium text-on-surface-variant tabular-nums"
                >
                  {derivedAmountGrams > 0
                    ? `about ${formatDerivedWeightLabel(derivedAmountGrams)}`
                    : amountBelowMinimum
                      ? `Below ${formatPaise(MIN_AMOUNT_ENTRY_PAISE)} minimum`
                      : `Enter whole rupees (min ${formatPaise(MIN_AMOUNT_ENTRY_PAISE)})`}
                </span>
              )}
            </div>

            {isKg && (
              <div className="flex shrink-0 items-center gap-xs">
                <button
                  type="button"
                  aria-label={isAmountMode ? "Clear amount" : "Clear weight"}
                  disabled={rawValue === ""}
                  onClick={() => {
                    setHasInteracted(true);
                    setRawValue("");
                  }}
                  className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-button border border-outline bg-surface px-sm text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container active:scale-[0.98] disabled:cursor-not-allowed disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant disabled:active:scale-100"
                >
                  Clear
                </button>
                {!isAmountMode && (
                  <div className="min-w-[116px]">
                    <SegmentedControl
                      label="Weight unit"
                      value={weightUnit}
                      onChange={handleWeightUnitSwitch}
                      options={[
                        { value: "kg", label: "kg" },
                        { value: "g", label: "g" },
                      ]}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      }
      footer={
        <div className="flex w-full flex-col gap-0.5">
          {alertText ? (
            <p
              id={emptyHintId}
              role="alert"
              className="inline-flex min-h-[26px] items-center gap-xs text-label-lg text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{alertText}</span>
            </p>
          ) : amountBelowMinimum ? (
            <p
              id={emptyHintId}
              role="status"
              className="inline-flex min-h-[26px] items-center gap-xs text-label-lg text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Minimum {formatPaise(MIN_AMOUNT_ENTRY_PAISE)}</span>
            </p>
          ) : (
            <div
              aria-live="polite"
              aria-atomic="true"
              className="flex items-center justify-between gap-sm text-label-lg"
            >
              <span className="inline-flex items-center gap-xs text-on-surface-variant">
                <span>Line total</span>
                {isEmpty && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      id={emptyHintId}
                      className="text-label-md font-normal text-on-surface-variant"
                    >
                      {isAmountMode
                        ? "Enter an amount"
                        : isKg
                          ? "Enter a weight"
                          : "Enter a quantity"}
                    </span>
                  </>
                )}
              </span>
              <span
                data-testid="line-total"
                className="text-headline-md text-on-surface tabular-nums"
              >
                {formatPaise(lineTotalPaise)}
              </span>
            </div>
          )}

          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="lg"
            fullWidth
            className="compact-sheet-cta"
            disabled={isEmpty}
            aria-describedby={isEmpty ? emptyHintId : undefined}
          >
            {editingItem ? "Update item" : "Add to cart"}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          handleAdd();
        }}
        className="flex flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(264px,1.05fr)] md:grid-rows-[auto_1fr] md:items-start md:gap-md"
      >
        {/* Quick chips: Row 1 (scrolls horizontally cleanly without focus-ring clipping) */}
        {(validLastEntry !== null ||
          (isAmountMode ? quickAmounts.length > 0 : isKg ? quickWeights.length > 0 : quickCounts.length > 0)) && (
          <div
            role="group"
            aria-label={
              isAmountMode
                ? "Quick amounts"
                : isKg
                  ? "Quick weights"
                  : "Quick quantities"
            }
            className="-mx-1 flex flex-nowrap items-center gap-xs overflow-x-auto px-1.5 py-1 md:col-start-1 md:row-start-1 md:mx-0 md:flex-wrap md:overflow-visible md:p-1"
          >
            {validLastEntry != null && (
              <Chip
                selected={isLastSelected}
                aria-label={
                  lastCrossesMode
                    ? `${formatLastEntryLabel(validLastEntry, product.unit)}, switches to ${validLastEntry.entryMode === "amount" ? "Amount" : "Weight"} mode`
                    : undefined
                }
                onClick={() => {
                  setHasInteracted(true);
                  if (
                    validLastEntry.entryMode === "amount" &&
                    validLastEntry.amountPaise !== undefined
                  ) {
                    setEntryMode("amount");
                    setRawValue(String(Math.trunc(validLastEntry.amountPaise / 100)));
                  } else {
                    setEntryMode("weight");
                    setRawValue(
                      isKg
                        ? gramsToDisplay(validLastEntry.quantity, weightUnit)
                        : String(validLastEntry.quantity),
                    );
                  }
                }}
                className="shrink-0 whitespace-nowrap px-md tabular-nums"
              >
                {formatLastEntryLabel(validLastEntry, product.unit)}
              </Chip>
            )}

            {isAmountMode
              ? quickAmounts.map((paise) => (
                  <Chip
                    key={paise}
                    selected={enteredAmountPaise === paise}
                    onClick={() => {
                      setHasInteracted(true);
                      setRawValue(String(Math.trunc(paise / 100)));
                    }}
                    className="shrink-0 whitespace-nowrap px-md tabular-nums"
                  >
                    {formatPaise(paise)}
                  </Chip>
                ))
              : isKg
                ? quickWeights.map((grams) => (
                    <Chip
                      key={grams}
                      selected={quantityInt === grams}
                      onClick={() => {
                        setHasInteracted(true);
                        setRawValue(gramsToDisplay(grams, weightUnit));
                      }}
                      className="shrink-0 whitespace-nowrap px-md tabular-nums"
                    >
                      {formatGrams(grams)}
                    </Chip>
                  ))
                : quickCounts.map((count) => (
                    <Chip
                      key={count}
                      selected={quantityInt === count}
                      onClick={() => {
                        setHasInteracted(true);
                        setRawValue(String(count));
                      }}
                      className="shrink-0 whitespace-nowrap px-md tabular-nums"
                    >
                      {count} {product.unit}
                    </Chip>
                  ))}
          </div>
        )}

        {/* Keypad */}
        <div className="md:col-start-2 md:row-start-1 md:row-span-2">
          <NumberPad
            compact
            label={
              isAmountMode
                ? "Amount numeric keypad"
                : isKg
                  ? "Weight numeric keypad"
                  : "Quantity numeric keypad"
            }
            leftKey={!isAmountMode && isKg && weightUnit === "kg" ? "decimal" : "clear"}
            onDigit={handleDigit}
            onDecimal={handleDecimal}
            onClear={() => {
              setHasInteracted(true);
              setRawValue("");
            }}
            onBackspace={handleBackspace}
          />
        </div>

        {/* Variants */}
        {product.variants.length > 0 && (
          <div
            role="group"
            aria-label="Cutting and packing options"
            className="flex flex-wrap items-center gap-xs py-1 md:col-start-1 md:row-start-2 md:p-0"
          >
            {product.variants.map((variant) => (
              <Chip
                key={variant}
                selected={selectedVariants.includes(variant)}
                onClick={() => toggleVariant(variant)}
                className="shrink-0 whitespace-nowrap malayalam-text"
              >
                {variant}
              </Chip>
            ))}
          </div>
        )}
      </form>
    </BottomSheet>
  );
}
