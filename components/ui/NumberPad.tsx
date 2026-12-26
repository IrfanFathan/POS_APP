"use client";

import { Delete } from "lucide-react";
import { cn } from "@/lib/cn";

type LeftKeyMode = "decimal" | "clear" | "empty";

type Props = {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onDecimal?: () => void;
  onClear?: () => void;
  leftKey?: LeftKeyMode;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
  className?: string;
};

const DIGIT_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function NumberPad({
  onDigit,
  onBackspace,
  onDecimal,
  onClear,
  leftKey = "decimal",
  disabled = false,
  compact = false,
  label = "Numeric keypad",
  className,
}: Props) {
  const keyBaseClass = cn(
    "inline-flex items-center justify-center rounded-card border tabular-nums transition-[color,background-color,border-color,box-shadow,transform] duration-state-change ease-state-change active:scale-[0.98]",
    compact ? "min-h-[50px] text-title-lg" : "min-h-[64px] text-headline-md",
    disabled
      ? "border-outline-variant bg-surface-container-high text-on-surface-variant cursor-not-allowed active:scale-100"
      : "border-outline bg-surface text-on-surface shadow-sm hover:bg-surface-container hover:shadow-card-float active:bg-surface-container-high",
  );

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("grid grid-cols-3", compact ? "gap-xs" : "gap-sm", className)}
    >
      {DIGIT_KEYS.map((digit) => (
        <button
          key={digit}
          type="button"
          disabled={disabled}
          onClick={() => onDigit(digit)}
          className={keyBaseClass}
        >
          {digit}
        </button>
      ))}

      {leftKey === "decimal" ? (
        <button
          type="button"
          disabled={disabled}
          aria-label="Decimal point"
          onClick={() => onDecimal?.()}
          className={keyBaseClass}
        >
          .
        </button>
      ) : leftKey === "clear" ? (
        <button
          type="button"
          disabled={disabled}
          aria-label="Clear"
          onClick={() => onClear?.()}
          className={cn(keyBaseClass, "text-title-md", !disabled && "text-primary")}
        >
          C
        </button>
      ) : (
        <div aria-hidden="true" />
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onDigit("0")}
        className={keyBaseClass}
      >
        0
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-label="Backspace"
        onClick={onBackspace}
        className={keyBaseClass}
      >
        <Delete className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
}
