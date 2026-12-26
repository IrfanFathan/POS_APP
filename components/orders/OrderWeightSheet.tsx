"use client";

import { AlertCircle, Check } from "lucide-react";
import { useState } from "react";
import {
  BottomSheet,
  Button,
  ErrorRetry,
  NumberPad,
  SegmentedControl,
} from "@/components/ui";
import { formatGrams, formatPaise, formatRate } from "@/lib/format";
import type { OrderItemView } from "@/lib/orders/queries";
import { computeOrderItemLineTotalPaise } from "@/lib/orders/validation";

type Props = {
  isOpen: boolean;
  item: OrderItemView | null;
  saving: boolean;
  error: string | null;
  canRetry: boolean;
  onClose: () => void;
  onSave: (orderItemId: string, finalQuantity: number) => void;
};

type WeightUnit = "kg" | "g";

function parseRawQuantityToInt(
  rawValue: string,
  productUnit: OrderItemView["unit"],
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

export function OrderWeightSheet({
  isOpen,
  item,
  saving,
  error,
  canRetry,
  onClose,
  onSave,
}: Props) {
  if (!item) return null;

  return (
    <OrderWeightSheetInner
      key={`${item.id}:${item.finalQuantity ?? item.plannedQuantity}`}
      isOpen={isOpen}
      item={item}
      saving={saving}
      error={error}
      canRetry={canRetry}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

function OrderWeightSheetInner({
  isOpen,
  item,
  saving,
  error,
  canRetry,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  item: OrderItemView;
  saving: boolean;
  error: string | null;
  canRetry: boolean;
  onClose: () => void;
  onSave: (orderItemId: string, finalQuantity: number) => void;
}) {
  const initialQty = item.finalQuantity ?? item.plannedQuantity;
  const initialUnit: WeightUnit =
    item.unit === "kg" && initialQty < 1000 ? "g" : "kg";

  const [weightUnit, setWeightUnit] = useState<WeightUnit>(initialUnit);
  const [rawInput, setRawInput] = useState<string>(() =>
    item.unit === "kg"
      ? gramsToDisplay(initialQty, initialUnit)
      : String(initialQty),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const quantity = parseRawQuantityToInt(rawInput, item.unit, weightUnit);
  const lineTotalPaise =
    quantity > 0
      ? computeOrderItemLineTotalPaise({
          unit: item.unit,
          unitPricePaise: item.unitPricePaise,
          pricingBasis: item.pricingBasis,
          entryMode: item.entryMode,
          lineTotalPaise: item.lineTotalPaise,
          plannedQuantity: item.plannedQuantity,
          finalQuantity: quantity,
        })
      : item.entryMode === "amount"
        ? item.lineTotalPaise
        : 0;

  function handleUnitSwitch(nextUnit: WeightUnit) {
    if (nextUnit === weightUnit) return;
    const currentGrams = parseRawQuantityToInt(rawInput, item.unit, weightUnit);
    setWeightUnit(nextUnit);
    setRawInput(currentGrams > 0 ? gramsToDisplay(currentGrams, nextUnit) : "");
    setValidationError(null);
  }

  function handleDigit(digit: string) {
    setValidationError(null);
    setRawInput((prev) => {
      if (item.unit === "kg" && weightUnit === "kg" && prev.includes(".")) {
        const [, frac = ""] = prev.split(".");
        if (frac.length >= 3) return prev;
      }
      if (prev.length >= 7) return prev;
      if (prev === "0" && digit === "0") return prev;
      if (prev === "0") return digit;
      return `${prev}${digit}`;
    });
  }

  function handleDecimal() {
    if (item.unit !== "kg" || weightUnit !== "kg") return;
    setValidationError(null);
    setRawInput((prev) => {
      if (prev.includes(".")) return prev;
      return prev === "" ? "0." : `${prev}.`;
    });
  }

  function handleBackspace() {
    setValidationError(null);
    setRawInput((prev) => prev.slice(0, -1));
  }

  function handleSubmit() {
    if (saving) return;
    if (quantity <= 0 || quantity > 500_000) {
      setValidationError(
        item.unit === "kg"
          ? "Enter a weight between 1g and 500 kg."
          : `Enter a quantity between 1 and 500,000 ${item.unit}.`,
      );
      return;
    }
    onSave(item.id, quantity);
  }

  const displayQty =
    quantity > 0
      ? item.unit === "kg"
        ? formatGrams(quantity)
        : `${quantity} ${item.unit}`
      : item.unit === "kg"
        ? `0 ${weightUnit}`
        : `0 ${item.unit}`;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      compact
      title={item.productName}
      subtitle={`Snapshot ${formatRate(item.unitPricePaise, item.unit)} • Planned ${
        item.unit === "kg"
          ? formatGrams(item.plannedQuantity)
          : `${item.plannedQuantity} ${item.unit}`
      }`}
      closeOnBackdropClick={!saving}
      footer={
        <div className="flex flex-col gap-xs">
          <div className="flex items-center justify-between text-title-md">
            <span className="text-on-surface-variant">
              {item.entryMode === "amount"
                ? `Fixed amount (total stays ${formatPaise(item.lineTotalPaise)})`
                : item.pricingBasis === "live_weight"
                  ? "Billed on live weight"
                  : "Updated line total"}
            </span>
            <span
              aria-live="polite"
              className="text-headline-md text-on-surface tabular-nums"
            >
              {formatPaise(lineTotalPaise)}
            </span>
          </div>
          <Button
            type="button"
            variant="commit"
            size="lg"
            fullWidth
            className="compact-sheet-cta"
            isLoading={saving}
            loadingText="Saving weight..."
            leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
            onClick={handleSubmit}
          >
            Save weight
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-sm">
        {error &&
          (canRetry ? (
            <ErrorRetry message={error} onRetry={handleSubmit} />
          ) : (
            <p role="alert" className="text-label-md text-danger">
              {error}
            </p>
          ))}

        {validationError && (
          <p
            role="alert"
            className="inline-flex items-center gap-xs text-label-md text-danger"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        )}

        <div className="flex items-center justify-between gap-sm rounded-card border border-outline-variant bg-surface-container-low px-md py-sm">
          <div className="flex flex-col">
            <span className="text-label-sm text-on-surface-variant">
              Final {item.unit === "kg" ? "weight" : "quantity"}
            </span>
            <span
              aria-live="polite"
              className="text-display-lg text-on-surface tabular-nums"
            >
              {displayQty}
            </span>
          </div>
          {item.unit === "kg" && (
            <SegmentedControl
              label="Weight unit"
              value={weightUnit}
              onChange={handleUnitSwitch}
              options={[
                { value: "kg", label: "kg", disabled: saving },
                { value: "g", label: "g", disabled: saving },
              ]}
            />
          )}
        </div>

        <NumberPad
          compact
          disabled={saving}
          leftKey={item.unit === "kg" && weightUnit === "kg" ? "decimal" : "clear"}
          onDigit={handleDigit}
          onBackspace={handleBackspace}
          onDecimal={handleDecimal}
          onClear={() => {
            setRawInput("");
            setValidationError(null);
          }}
        />
      </div>
    </BottomSheet>
  );
}

