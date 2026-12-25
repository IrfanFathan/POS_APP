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
  formatGrams,
  formatPaise,
  formatRate,
} from "@/lib/format";
import type { SellProduct } from "@/lib/sales/queries";

export type CartItemDraft = {
  id: string;
  productId: string;
  productName: string;
  unit: SellProduct["unit"];
  unitPricePaise: number;
  imageUrl: string | null;
  availableVariants: string[];
  quantity: number; // grams for kg, count for piece/pack
  variants: string[];
};

type Props = {
  isOpen: boolean;
  product: SellProduct | null;
  editingItem?: CartItemDraft | null;
  lastQuantity?: number | null;
  existingInCartLabel?: string | null;
  onClose: () => void;
  onConfirm: (item: CartItemDraft) => void;
};

type WeightUnit = "kg" | "g";

const KG_QUICK_GRAMS = [250, 500, 1000, 2000] as const;
const PIECE_QUICK_COUNTS = [6, 12, 30] as const;
const PACK_QUICK_COUNTS = [1, 2, 5] as const;
const MAX_LAST_QUANTITY = 500_000;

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

function gramsToDisplay(grams: number, weightUnit: WeightUnit): string {
  if (grams <= 0) return "";
  if (weightUnit === "g") return String(grams);
  const whole = Math.trunc(grams / 1000);
  const rem = grams % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, "0").replace(/0+$/, "")}`;
}

function formatLastQuantityLabel(
  quantity: number,
  unit: SellProduct["unit"],
): string {
  return unit === "kg"
    ? `Last: ${formatGrams(quantity)}`
    : `Last: ${quantity} ${unit}`;
}

export function WeightEntrySheet({
  isOpen,
  product,
  editingItem,
  lastQuantity = null,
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
  existingInCartLabel,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  product: SellProduct;
  editingItem: CartItemDraft | null;
  lastQuantity: number | null;
  existingInCartLabel?: string | null;
  onClose: () => void;
  onConfirm: (item: CartItemDraft) => void;
}) {
  const formId = useId();
  const emptyHintId = useId();
  const isKg = product.unit === "kg";
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [rawValue, setRawValue] = useState<string>(() => {
    if (editingItem) {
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

  const quantityInt = parseRawQuantityToInt(rawValue, product.unit, weightUnit);
  const lineTotalPaise =
    quantityInt > 0
      ? computeLineTotalPaise(quantityInt, product.pricePaise, product.unit)
      : 0;
  const isEmpty = quantityInt <= 0;
  // Avoid flashing an error mid-entry when user types "0" on the way to "0.5"
  const showEmptyError = hasInteracted && rawValue === "" && isEmpty;
  const hasValidImg = Boolean(
    product.imageUrl && failedUrl !== product.imageUrl,
  );
  const imgSrc = hasValidImg ? product.imageUrl! : PRODUCT_IMAGE_PLACEHOLDER;

  function handleDigit(digit: string) {
    setHasInteracted(true);
    setRawValue((prev) => {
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
    if (!isKg || weightUnit !== "kg") return;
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
    if (isEmpty) {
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
      quantity: quantityInt,
      variants: selectedVariants,
    });
  }

  const validLastQuantity =
    lastQuantity != null &&
    Number.isSafeInteger(lastQuantity) &&
    lastQuantity > 0 &&
    lastQuantity <= MAX_LAST_QUANTITY
      ? lastQuantity
      : null;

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
      subtitleClassName="text-primary"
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
        <div className="flex flex-wrap items-center justify-between gap-sm rounded-card border border-outline-variant bg-surface-container-low px-md py-0.5">
          <div
            aria-live="polite"
            aria-atomic="true"
            className="flex items-baseline gap-xs tabular-nums"
          >
            <span
              data-testid="quantity-display"
              className="text-headline-lg text-on-surface"
            >
              {rawValue || "0"}
            </span>
            <span className="text-title-md text-on-surface-variant">
              {isKg ? weightUnit : product.unit}
            </span>
          </div>

          {isKg && (
            <div className="flex shrink-0 items-center gap-xs">
              <button
                type="button"
                aria-label="Clear weight"
                disabled={rawValue === ""}
                onClick={() => {
                  setHasInteracted(true);
                  setRawValue("");
                }}
                className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-button border border-outline bg-surface px-sm text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container active:scale-[0.98] disabled:cursor-not-allowed disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant disabled:active:scale-100"
              >
                Clear
              </button>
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
            </div>
          )}
        </div>
      }
      footer={
        <div className="flex w-full flex-col gap-0.5">
          {showEmptyError ? (
            <p
              id={emptyHintId}
              role="alert"
              className="inline-flex min-h-[26px] items-center gap-xs text-label-lg text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isKg ? "Enter a weight" : "Enter a quantity"}</span>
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
                      {isKg ? "Enter a weight" : "Enter a quantity"}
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
        {/* Quick chips: Row 1 (above fold on phone, left col row 1 on tablet) */}
        <div
          role="group"
          aria-label={isKg ? "Quick weights" : "Quick quantities"}
          className="-mx-1 flex flex-nowrap items-center gap-xs overflow-x-auto px-1 py-1 md:col-start-1 md:row-start-1 md:mx-0 md:flex-wrap md:overflow-visible md:p-0"
        >
          {validLastQuantity != null && (
            <Chip
              selected={quantityInt === validLastQuantity}
              onClick={() => {
                setHasInteracted(true);
                setRawValue(
                  isKg
                    ? gramsToDisplay(validLastQuantity, weightUnit)
                    : String(validLastQuantity),
                );
              }}
              className="shrink-0 whitespace-nowrap px-md tabular-nums"
            >
              {formatLastQuantityLabel(validLastQuantity, product.unit)}
            </Chip>
          )}
          {isKg
            ? KG_QUICK_GRAMS.map((grams) => (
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
            : (product.unit === "piece"
                ? PIECE_QUICK_COUNTS
                : PACK_QUICK_COUNTS
              ).map((count) => (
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

        {/* Keypad follows Quick chips directly in DOM and on phone so Tab order matches visual order */}
        <div className="md:col-start-2 md:row-start-1 md:row-span-2">
          <NumberPad
            compact
            label={isKg ? "Weight numeric keypad" : "Quantity numeric keypad"}
            leftKey={isKg && weightUnit === "kg" ? "decimal" : "clear"}
            onDigit={handleDigit}
            onDecimal={handleDecimal}
            onClear={() => {
              setHasInteracted(true);
              setRawValue("");
            }}
            onBackspace={handleBackspace}
          />
        </div>

        {/* Optional product variants follow keypad in DOM and on phone (zero order-last mismatch) */}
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
