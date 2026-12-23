"use client";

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
            "relative inline-flex h-[28px] w-[48px] items-center overflow-hidden rounded-full border-2 transition-colors duration-state-change ease-state-change",
            disabled
              ? "bg-surface-container-high border-outline-variant"
              : checked
                ? "bg-success border-success"
                : "bg-surface-container border-outline",
          )}
        >
          <span
            className={cn(
              "inline-block h-[20px] w-[20px] rounded-full bg-surface shadow-sm transition-transform duration-state-change ease-state-change",
              checked ? "translate-x-[22px]" : "translate-x-[2px]",
            )}
          />
        </span>
      </button>
    </div>
  );
}
