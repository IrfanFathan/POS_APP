"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button, Chip } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  MAX_QUICK_AMOUNT_PAISE,
  MAX_QUICK_COUNT,
  MAX_QUICK_OPTIONS_LEN,
  MAX_QUICK_WEIGHT_G,
  MIN_QUICK_COUNT,
  MIN_QUICK_WEIGHT_G,
  normalizeQuickOptionsList,
} from "@/lib/catalog/validation";
import { formatGrams, formatPaise, MIN_AMOUNT_ENTRY_PAISE } from "@/lib/format";

export type QuickOptionKind = "weight" | "amount" | "count";

type ListEditorProps = {
  kind: QuickOptionKind;
  title: string;
  values: number[];
  allowEmpty: boolean;
  disabled?: boolean;
  unitSuffix?: string;
  onChange: (nextValues: number[]) => void;
};

function formatQuickOptionChip(
  kind: QuickOptionKind,
  value: number,
  unitSuffix?: string,
): string {
  if (kind === "weight") return formatGrams(value);
  if (kind === "amount") return formatPaise(value);
  return unitSuffix ? `${value} ${unitSuffix}` : String(value);
}

export function QuickOptionListEditor({
  kind,
  title,
  values,
  allowEmpty,
  disabled = false,
  unitSuffix,
  onChange,
}: ListEditorProps) {
  const [draft, setDraft] = useState("");
  const [weightUnit, setWeightUnit] = useState<"g" | "kg">("g");
  const [error, setError] = useState<string | null>(null);

  const inputId = `quick-${kind}-input`;
  const atLimit = values.length >= MAX_QUICK_OPTIONS_LEN;

  const inputLabel =
    kind === "weight"
      ? `Add quick weight (${weightUnit})`
      : kind === "amount"
        ? "Add quick amount (₹)"
        : "Add quick count";

  const addButtonLabel =
    kind === "weight"
      ? "Add weight"
      : kind === "amount"
        ? "Add amount"
        : "Add count";

  function handleAdd() {
    setError(null);
    const trimmed = draft.trim();
    if (!trimmed) {
      setError(
        kind === "weight"
          ? "Enter a weight to add."
          : kind === "amount"
            ? "Enter whole rupees to add."
            : "Enter a count to add.",
      );
      return;
    }

    let normalizedVal = 0;

    if (kind === "weight") {
      if (weightUnit === "kg") {
        if (!/^\d+(?:\.\d{1,3})?$/.test(trimmed)) {
          setError("Enter up to 3 decimals for kg (e.g. 1.5).");
          return;
        }
        const [w = "0", f = ""] = trimmed.split(".");
        normalizedVal =
          Number.parseInt(w, 10) * 1000 +
          Number.parseInt(f.padEnd(3, "0"), 10);
      } else {
        if (!/^\d+$/.test(trimmed)) {
          setError("Enter whole grams (e.g. 250).");
          return;
        }
        normalizedVal = Number.parseInt(trimmed, 10);
      }

      if (normalizedVal < MIN_QUICK_WEIGHT_G || normalizedVal > MAX_QUICK_WEIGHT_G) {
        setError("Enter a weight between 1 g and 20 kg.");
        return;
      }
    } else if (kind === "amount") {
      if (!/^\d+$/.test(trimmed)) {
        setError("Amount options must be whole rupees.");
        return;
      }
      const rupees = Number.parseInt(trimmed, 10);
      normalizedVal = rupees * 100;
      if (
        normalizedVal < MIN_AMOUNT_ENTRY_PAISE ||
        normalizedVal > MAX_QUICK_AMOUNT_PAISE
      ) {
        setError(
          `Enter an amount from ₹${MIN_AMOUNT_ENTRY_PAISE / 100} to ₹${MAX_QUICK_AMOUNT_PAISE / 100}.`,
        );
        return;
      }
    } else {
      if (!/^\d+$/.test(trimmed)) {
        setError("Count options must be whole numbers.");
        return;
      }
      normalizedVal = Number.parseInt(trimmed, 10);
      if (normalizedVal < MIN_QUICK_COUNT || normalizedVal > MAX_QUICK_COUNT) {
        setError(`Enter a count from ${MIN_QUICK_COUNT} to ${MAX_QUICK_COUNT}.`);
        return;
      }
    }

    if (values.includes(normalizedVal)) {
      setError("This value is already in the list.");
      return;
    }

    if (values.length >= MAX_QUICK_OPTIONS_LEN) {
      setError(`Maximum ${MAX_QUICK_OPTIONS_LEN} options allowed.`);
      return;
    }

    const next = normalizeQuickOptionsList([...values, normalizedVal]);
    onChange(next);
    setDraft("");
  }

  function handleRemove(value: number) {
    setError(null);
    if (!allowEmpty && values.length <= 1) {
      setError("Keep at least one store default option.");
      return;
    }
    onChange(values.filter((v) => v !== value));
  }

  return (
    <div className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md">
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <span className="text-label-lg text-on-surface">{title}</span>
        <span className="text-label-sm text-on-surface-variant tabular-nums">
          {values.length} / {MAX_QUICK_OPTIONS_LEN}
        </span>
      </div>

      {values.length === 0 ? (
        <p className="rounded-button border border-dashed border-outline-variant px-md py-sm text-body-md text-on-surface-variant">
          No quick chips configured — cashiers can still enter any value on the keypad.
        </p>
      ) : (
        <div className="flex flex-wrap gap-sm" role="list" aria-label={`${title} chips`}>
          {values.map((val) => {
            const label = formatQuickOptionChip(kind, val, unitSuffix);
            const blockDelete = !allowEmpty && values.length <= 1;
            return (
              <div
                key={val}
                role="listitem"
                className="inline-flex min-h-touch-min items-center gap-xs rounded-chip border border-outline bg-surface-container-low pl-md pr-xs text-label-lg text-on-surface tabular-nums"
              >
                <span>{label}</span>
                <button
                  type="button"
                  disabled={disabled || blockDelete}
                  onClick={() => handleRemove(val)}
                  aria-label={`Remove ${label}`}
                  className={cn(
                    "inline-flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
                    "disabled:cursor-not-allowed disabled:opacity-40",
                  )}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {!disabled && (
        <div className="flex flex-col gap-xs pt-xs">
          <div className="flex flex-wrap items-end gap-sm">
            <div className="flex min-w-[140px] flex-1 flex-col gap-1">
              <label htmlFor={inputId} className="text-label-sm text-on-surface-variant">
                {inputLabel}
              </label>
              <input
                id={inputId}
                type="text"
                inputMode={kind === "weight" && weightUnit === "kg" ? "decimal" : "numeric"}
                value={draft}
                disabled={atLimit}
                placeholder={
                  kind === "weight"
                    ? weightUnit === "kg"
                      ? "e.g. 1.5"
                      : "e.g. 250"
                    : kind === "amount"
                      ? "e.g. 150"
                      : "e.g. 6"
                }
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAdd();
                  }
                }}
                className="min-h-touch-min w-full rounded-input border border-outline bg-surface px-md text-body-lg text-on-surface tabular-nums placeholder:text-on-surface-variant focus:border-primary focus:outline-none disabled:bg-surface-container-high"
              />
            </div>

            {kind === "weight" && (
              <div
                role="group"
                aria-label="Weight input unit"
                className="inline-flex min-h-touch-min rounded-button border border-outline-variant bg-surface-container-low p-1"
              >
                {(["g", "kg"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={weightUnit === u}
                    onClick={() => setWeightUnit(u)}
                    className={cn(
                      "min-h-[38px] min-w-[44px] rounded-sm px-sm text-label-md font-semibold",
                      weightUnit === u
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface",
                    )}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}

            <Button
              type="button"
              variant="outlined"
              size="md"
              disabled={atLimit}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={handleAdd}
            >
              {addButtonLabel}
            </Button>
          </div>

          {error && (
            <p role="alert" className="text-label-md text-danger">
              {error}
            </p>
          )}
        </div>
      )}

      {values.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-hairline-soft pt-xs">
          <span className="text-label-sm text-on-surface-variant">
            POS chip preview
          </span>
          <div className="flex flex-wrap gap-xs">
            {values.map((val) => (
              <Chip key={val} selected={false} className="pointer-events-none">
                {formatQuickOptionChip(kind, val, unitSuffix)}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
