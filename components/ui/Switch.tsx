"use client";

import { Check } from "lucide-react";
import { useId } from "react";
import { cn } from "@/lib/cn";

type Props = {
  id?: string;
  label: string;
  hideLabel?: boolean;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

export function Switch({
  id,
  label,
  hideLabel = false,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: Props) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  const descriptionId = `${switchId}-desc`;

  return (
    <div
      className={cn(
        "flex min-h-touch-min items-center justify-between gap-md rounded-button px-xs py-xs",
        className,
      )}
    >
      <div className={hideLabel ? "sr-only" : "flex flex-col min-w-0"}>
        <label
          id={labelId}
          htmlFor={switchId}
          className={cn(
            "text-body-lg font-medium select-none",
            disabled ? "text-on-surface-variant" : "text-on-surface cursor-pointer",
          )}
        >
          {label}
        </label>
        {description && !hideLabel && (
          <p id={descriptionId} className="text-body-md text-on-surface-variant">
            {description}
          </p>
        )}
      </div>

      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-end disabled:cursor-not-allowed"
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-7 w-12 items-center rounded-full border-2 transition-colors duration-state-change ease-state-change",
            disabled
              ? checked
                ? "bg-success-container border-success"
                : "bg-surface-container-high border-outline-variant"
              : checked
                ? "bg-success border-success"
                : "bg-surface-container border-outline",
          )}
        >
          {disabled && checked && (
            <Check
              className="absolute left-1 h-3 w-3 text-on-success-container"
              strokeWidth={3}
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              "inline-block h-5 w-5 rounded-full bg-surface shadow-sm transition-transform duration-state-change ease-state-change",
              disabled && checked && "border border-success",
              checked ? "translate-x-5" : "translate-x-0.5",
            )}
          />
        </span>
      </button>
    </div>
  );
}
