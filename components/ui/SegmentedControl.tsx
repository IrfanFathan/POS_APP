"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

type Props<T extends string> = {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaDescribedBy?: string;
  className?: string;
};

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  ariaDescribedBy,
  className,
}: Props<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasSelectedEnabled = options.some(
    (option) => option.value === value && !option.disabled,
  );
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);

  function moveSelection(currentIndex: number, direction: 1 | -1): void {
    const count = options.length;
    for (let step = 1; step <= count; step += 1) {
      const nextIndex = (currentIndex + direction * step + count) % count;
      const candidate = options[nextIndex];
      if (candidate && !candidate.disabled) {
        onChange(candidate.value);
        buttonRefs.current[nextIndex]?.focus();
        return;
      }
    }
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      moveSelection(index, 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      moveSelection(index, -1);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={ariaDescribedBy}
      className={cn(
        "flex w-full flex-wrap gap-xs rounded-card border border-outline-variant bg-surface-container-low p-1",
        className,
      )}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value;
        const isDisabled = Boolean(option.disabled);
        const tabIndex = isDisabled
          ? -1
          : isSelected || (!hasSelectedEnabled && index === firstEnabledIndex)
            ? 0
            : -1;

        return (
          <button
            key={option.value}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={tabIndex}
            disabled={isDisabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "flex min-h-touch-min min-w-touch-min flex-auto items-center justify-center gap-xs rounded-button px-md py-sm text-label-lg transition-[color,background-color,border-color,box-shadow] duration-state-change ease-state-change",
              isDisabled
                ? "bg-surface-container-high text-on-surface-variant border border-transparent cursor-not-allowed"
                : isSelected
                  ? "bg-primary text-on-primary border border-primary shadow-sm"
                  : "bg-transparent text-on-surface border border-transparent hover:bg-surface hover:shadow-sm",
            )}
          >
            {isSelected && (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
