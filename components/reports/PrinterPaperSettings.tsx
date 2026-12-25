"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import {
  readSavedPaperSize,
  savePaperSize,
  type InvoicePaperSize,
} from "@/lib/invoice/template";

const OPTIONS: ReadonlyArray<{
  value: InvoicePaperSize;
  label: string;
  description: string;
}> = [
  {
    value: "a4",
    label: "A4 (Standard / PDF)",
    description: "Full-width business invoice for office printers & Save as PDF",
  },
  {
    value: "80mm",
    label: "80 mm Thermal",
    description: "Standard counter thermal receipt roll",
  },
  {
    value: "58mm",
    label: "58 mm Thermal",
    description: "Compact handheld thermal receipt roll",
  },
];

export function PrinterPaperSettings() {
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(() =>
    readSavedPaperSize(),
  );

  function handleSelect(value: InvoicePaperSize) {
    setPaperSize(value);
    savePaperSize(value);
  }

  return (
    <section
      aria-label="Default invoice paper size"
      className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg shadow-sm"
    >
      <div className="flex flex-col gap-xs">
        <h2 className="text-title-lg text-on-surface">
          Default invoice paper size
        </h2>
        <p className="text-body-md text-on-surface-variant">
          Used across Print / Save PDF on receipts and bill reprints.
        </p>
      </div>

      <div role="radiogroup" aria-label="Paper size" className="flex flex-col gap-sm">
        {OPTIONS.map((option) => {
          const selected = paperSize === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelect(option.value)}
              className={cn(
                "flex min-h-touch-min flex-col items-start gap-0.5 rounded-card border px-md py-sm text-left transition-[border-color,background-color,box-shadow]",
                selected
                  ? "border-primary bg-primary-container/40 text-on-surface shadow-sm"
                  : "border-outline-variant bg-surface text-on-surface hover:bg-surface-container",
              )}
            >
              <span className="text-title-md">{option.label}</span>
              <span className="text-body-md text-on-surface-variant">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

