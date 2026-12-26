"use client";

import { Plus, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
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

function getRangeHint(kind: QuickOptionKind, weightUnit: "g" | "kg"): string {
  if (kind === "weight") {
    return weightUnit === "kg"
      ? "Enter 0.001 to 20 kg (up to 3 decimals)."
      : "Enter whole grams from 1 to 20,000 g (20 kg max).";
  }
  if (kind === "amount") {
    return `Whole rupees from ₹${MIN_AMOUNT_ENTRY_PAISE / 100} to ₹${(MAX_QUICK_AMOUNT_PAISE / 100).toLocaleString("en-IN")}.`;
  }
  return `Whole numbers from ${MIN_QUICK_COUNT} to ${MAX_QUICK_COUNT.toLocaleString("en-IN")}.`;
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
  const [liveStatus, setLiveStatus] = useState<string>("");

  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const limitHintId = useId();
  const blockDeleteHintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const atLimit = values.length >= MAX_QUICK_OPTIONS_LEN;
  const blockDelete = !allowEmpty && values.length <= 1;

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

  const rangeHint = getRangeHint(kind, weightUnit);

  const describedBy =
    [error ? errorId : null, atLimit ? limitHintId : hintId]
      .filter(Boolean)
      .join(" ") || undefined;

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
    const label = formatQuickOptionChip(kind, normalizedVal, unitSuffix);
    onChange(next);
    setDraft("");
    setLiveStatus(`${label} added (${next.length} of ${MAX_QUICK_OPTIONS_LEN}).`);

    if (next.length >= MAX_QUICK_OPTIONS_LEN) {
      requestAnimationFrame(() => headingRef.current?.focus());
    }
  }

  function handleRemove(value: number) {
    setError(null);
    if (!allowEmpty && values.length <= 1) {
      setError("Keep at least one store default option.");
      return;
    }
    const label = formatQuickOptionChip(kind, value, unitSuffix);
    const next = values.filter((v) => v !== value);
    onChange(next);
    setLiveStatus(`${label} removed.`);
  }

  return (
    <div className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md">
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <h3
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-label-lg text-on-surface focus:outline-none"
        >
          {title}
        </h3>
        <span className="text-label-sm text-on-surface-variant tabular-nums">
          {values.length} / {MAX_QUICK_OPTIONS_LEN}
        </span>
      </div>

      <p aria-live="polite" className="sr-only">
        {liveStatus}
      </p>

      {values.length === 0 ? (
        <p className="rounded-button border border-dashed border-outline-variant px-md py-sm text-body-md text-on-surface-variant">
          No quick chips configured — cashiers can still enter any value on the keypad.
        </p>
      ) : (
        <div className="flex flex-col gap-xs">
          <ul
            className="flex flex-wrap gap-sm"
            aria-labelledby={headingId}
          >
            {values.map((val) => {
              const label = formatQuickOptionChip(kind, val, unitSuffix);
              return (
                <li
                  key={val}
                  className="inline-flex min-h-touch-min items-center gap-xs rounded-chip border border-outline bg-surface-container-low pl-md pr-xs text-label-lg text-on-surface tabular-nums"
                >
                  <span>{label}</span>
                  <button
                    type="button"
                    disabled={disabled || blockDelete}
                    onClick={() => handleRemove(val)}
                    aria-label={`Remove ${label}`}
                    aria-describedby={blockDelete ? blockDeleteHintId : undefined}
                    className={cn(
                      "inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                      "disabled:cursor-not-allowed disabled:opacity-40",
                    )}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {blockDelete && (
            <p id={blockDeleteHintId} className="text-label-sm text-on-surface-variant">
              Keep at least 1 store default option.
            </p>
          )}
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
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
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
                className="min-h-touch-min w-full rounded-input border border-outline bg-surface px-md text-body-lg text-on-surface tabular-nums placeholder:text-on-surface-variant focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:bg-surface-container-high"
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
                      "min-h-touch-min min-w-touch-min rounded-sm px-sm text-label-md font-semibold",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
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
              aria-describedby={atLimit ? limitHintId : undefined}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={handleAdd}
            >
              {addButtonLabel}
            </Button>
          </div>

          <p id={hintId} className="text-label-sm text-on-surface-variant">
            {rangeHint}
          </p>

          {atLimit && (
            <p id={limitHintId} className="text-label-sm text-on-surface-variant">
              Maximum {MAX_QUICK_OPTIONS_LEN} options reached. Remove one to add another.
            </p>
          )}

          {error && (
            <p id={errorId} role="alert" className="text-label-md text-danger">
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
          <ul
            aria-label={`${title} POS chip preview`}
            className="flex flex-wrap gap-xs"
          >
            {values.map((val) => (
              <li
                key={val}
                className="inline-flex min-h-[36px] items-center rounded-chip border border-outline-variant bg-surface-container-low px-md text-label-md text-on-surface tabular-nums"
              >
                {formatQuickOptionChip(kind, val, unitSuffix)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
