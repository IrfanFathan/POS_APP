"use client";

import { Check, Copy, FileDown, MessageCircle, Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  applyPaperSizeForPrint,
  buildWhatsAppInvoiceText,
  buildWhatsAppInvoiceUrl,
  readSavedPaperSize,
  savePaperSize,
  type InvoiceData,
  type InvoicePaperSize,
} from "@/lib/invoice/template";

type Props = {
  invoice: InvoiceData;
  paperSize?: InvoicePaperSize;
  onPaperSizeChange?: (size: InvoicePaperSize) => void;
  showWhatsApp?: boolean;
  whatsAppDisabledHint?: string;
  compact?: boolean;
};

const PAPER_OPTIONS: ReadonlyArray<{ value: InvoicePaperSize; label: string }> =
  [
    { value: "a4", label: "A4" },
    { value: "80mm", label: "80 mm" },
    { value: "58mm", label: "58 mm" },
  ];

/**
 * Shared Print, Save PDF, Paper Size, Copy, and WhatsApp sharing controls
 * bound to a single InvoiceData source.
 */
export function InvoicePrintActions({
  invoice,
  paperSize: controlledPaperSize,
  onPaperSizeChange,
  showWhatsApp = true,
  whatsAppDisabledHint = "No phone number saved",
  compact = false,
}: Props) {
  const [internalPaperSize, setInternalPaperSize] = useState<InvoicePaperSize>(
    () => readSavedPaperSize(),
  );
  const [copied, setCopied] = useState(false);

  const paperSize = controlledPaperSize ?? internalPaperSize;

  useEffect(() => {
    applyPaperSizeForPrint(paperSize);
  }, [paperSize]);

  const whatsappUrl = useMemo(
    () => buildWhatsAppInvoiceUrl(invoice),
    [invoice],
  );

  function handleSelectPaper(next: InvoicePaperSize) {
    savePaperSize(next);
    if (onPaperSizeChange) {
      onPaperSizeChange(next);
    } else {
      setInternalPaperSize(next);
    }
  }

  function handlePrintOrPdf() {
    applyPaperSizeForPrint(paperSize);
    window.print();
  }

  async function handleCopyText() {
    const text = buildWhatsAppInvoiceText(invoice);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  return (
    <div className="no-print flex w-full flex-col gap-sm print:hidden">
      {/* Paper Size Selector */}
      <div className="flex flex-wrap items-center justify-between gap-xs rounded-card border border-outline-variant bg-surface-container-low px-md py-xs">
        <span className="text-label-md text-on-surface-variant">
          Paper size
        </span>
        <div
          role="group"
          aria-label="Paper size"
          className="flex items-center gap-xs"
        >
          {PAPER_OPTIONS.map((opt) => {
            const active = paperSize === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPaper(opt.value)}
                className={cn(
                  "min-h-[36px] rounded-full px-md py-xs text-label-md transition-colors",
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "bg-surface text-on-surface border border-outline-variant hover:bg-surface-container",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* WhatsApp Share */}
      {showWhatsApp &&
        (whatsappUrl ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "inline-flex w-full items-center justify-center gap-sm rounded-button border-2 border-success bg-surface px-xl py-md text-title-md font-semibold text-success malayalam-text hover:bg-success-container/30",
              compact ? "min-h-touch-min" : "min-h-[64px]",
            )}
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              Send bill on WhatsApp
              <span className="sr-only"> (opens in new tab)</span>
            </span>
          </a>
        ) : (
          <Button
            type="button"
            variant="outlined"
            size={compact ? "md" : "lg"}
            fullWidth
            disabled
            disabledHint={whatsAppDisabledHint}
            leftIcon={<MessageCircle className="h-5 w-5" aria-hidden="true" />}
          >
            Send bill on WhatsApp
          </Button>
        ))}

      {/* Print / Save PDF & Copy */}
      <div className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2">
        <Button
          type="button"
          variant="outlined"
          fullWidth
          leftIcon={<Printer className="h-5 w-5" aria-hidden="true" />}
          onClick={handlePrintOrPdf}
        >
          Print / Save PDF
        </Button>

        <Button
          type="button"
          variant="outlined"
          fullWidth
          leftIcon={
            copied ? (
              <Check className="h-5 w-5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-5 w-5" aria-hidden="true" />
            )
          }
          onClick={() => void handleCopyText()}
        >
          {copied ? "Copied bill" : "Copy bill text"}
        </Button>
      </div>

      <p className="flex items-center justify-center gap-xs text-center text-label-sm text-on-surface-variant">
        <FileDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Choose &ldquo;Save as PDF&rdquo; in the print dialog for PDF export
        </span>
      </p>
    </div>
  );
}

