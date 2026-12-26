"use client";

import { Wallet } from "lucide-react";
import { BrandMark } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatPaise, formatPaymentMode, formatRate } from "@/lib/format";
import {
  formatDerivedWeightLabel,
  formatInvoiceDateTime,
  formatInvoiceQuantity,
  type InvoiceData,
  type InvoicePaperSize,
} from "@/lib/invoice/template";

type Props = {
  invoice: InvoiceData;
  paperSize?: InvoicePaperSize;
  className?: string;
};

const PAPER_CONTAINER_CLASSES: Record<InvoicePaperSize, string> = {
  a4: "w-full",
  "80mm": "mx-auto w-full max-w-[340px]",
  "58mm": "mx-auto w-full max-w-[260px]",
};

/**
 * Diagonal candy-stripe accent bar matching the canonical invoice template
 * (top and bottom edge bands).
 */
function InvoiceStripeBar() {
  return (
    <div
      aria-hidden="true"
      className="h-2.5 w-full shrink-0"
      style={{
        backgroundImage:
          "repeating-linear-gradient(-45deg, var(--color-primary) 0 10px, #ffffff 10px 20px)",
      }}
    />
  );
}

/**
 * Script "Thank You" signature mark for the invoice footer (offline & print safe).
 */
function ThankYouScript({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 210 58"
      aria-label="Thank You"
      role="img"
      className={cn("h-10 w-auto text-on-surface", className)}
    >
      <text
        x="105"
        y="40"
        textAnchor="middle"
        fill="currentColor"
        style={{
          fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive",
          fontSize: "34px",
          fontStyle: "italic",
          fontWeight: 500,
        }}
      >
        Thank You
      </text>
    </svg>
  );
}

/**
 * Single canonical invoice template matching the shop's bordered Invoice layout,
 * rendered across checkout preview, post-sale receipt, bill detail/reprint,
 * and print/PDF output.
 */
export function InvoiceTemplate({
  invoice,
  paperSize = "a4",
  className,
}: Props) {
  const isThermal = paperSize !== "a4";
  const isVoided = Boolean(invoice.voidInfo);
  const dateTimeLabel = formatInvoiceDateTime(invoice.createdAt);

  return (
    <article
      aria-label={`Invoice ${invoice.billNumber}`}
      data-testid="canonical-invoice"
      data-paper-size={paperSize}
      className={cn(
        "invoice-print-surface flex flex-col overflow-hidden rounded-card border border-outline-variant bg-surface text-left text-on-surface shadow-sm malayalam-text",
        isThermal ? "text-label-md" : "text-body-md",
        PAPER_CONTAINER_CLASSES[paperSize],
        className,
      )}
    >
      <InvoiceStripeBar />

      <div
        className={cn(
          "flex flex-col",
          isThermal ? "gap-md p-md" : "gap-lg p-md sm:p-xl",
        )}
      >
        {/* Status Banner (Preview or Voided) */}
        {invoice.isPreview && (
          <div className="rounded-button border border-outline bg-surface-container-low px-sm py-xs text-center text-label-md uppercase tracking-wide text-on-surface-variant">
            Bill preview — not yet finalized
          </div>
        )}

        {isVoided && (
          <div className="rounded-button border border-danger bg-danger-container px-sm py-xs text-center text-label-md uppercase tracking-wide text-on-danger-container">
            Voided Bill
            {invoice.voidInfo?.voidReason
              ? ` • ${invoice.voidInfo.voidReason}`
              : ""}
          </div>
        )}

        {/* Centered Title */}
        <h2
          className={cn(
            "text-center font-normal tracking-tight text-on-surface",
            isThermal ? "text-headline-md" : "text-display-lg",
          )}
        >
          Invoice
        </h2>

        {/* Two-Column Header: BILL TO (left) & DATE / BILL NO (right) */}
        <section
          aria-label="Invoice details"
          className={cn(
            "grid gap-md",
            isThermal ? "grid-cols-1" : "grid-cols-1 min-[340px]:grid-cols-2",
          )}
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface">
              BILL TO :
            </span>
            <span className="break-words text-title-md font-bold text-on-surface malayalam-text">
              {invoice.customerName}
            </span>
            {invoice.customerPhone && (
              <span className="text-body-md text-on-surface-variant tabular-nums">
                +91 {invoice.customerPhone}
              </span>
            )}
            {invoice.billHeader?.trim() && (
              <span className="text-label-sm text-on-surface-variant malayalam-text">
                {invoice.billHeader.trim()}
              </span>
            )}
          </div>

          <div
            className={cn(
              "flex min-w-0 flex-col gap-0.5",
              !isThermal && "min-[340px]:items-end min-[340px]:text-right",
            )}
          >
            <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface">
              {invoice.duePaise > 0 ? "BILL DATE / DUE :" : "DATE :"}
            </span>
            <span className="text-label-md text-on-surface tabular-nums whitespace-nowrap">
              {dateTimeLabel || "—"}
            </span>
            <span className="text-title-md font-semibold text-on-surface tabular-nums">
              {invoice.billNumber}
            </span>
          </div>
        </section>

        {/* Full-Grid Bordered 4-Column Items Table */}
        <section aria-label="Invoice items" className="w-full overflow-x-auto">
          <table className="w-full border-collapse border border-on-surface text-left">
            <thead>
              <tr className="border-b border-on-surface bg-surface">
                <th
                  scope="col"
                  className={cn(
                    "border-r border-on-surface text-center font-semibold text-on-surface",
                    isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                  )}
                >
                  Qty
                </th>
                <th
                  scope="col"
                  className={cn(
                    "border-r border-on-surface font-semibold text-on-surface",
                    isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                  )}
                >
                  Description
                </th>
                <th
                  scope="col"
                  className={cn(
                    "border-r border-on-surface text-center font-semibold text-on-surface",
                    isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                  )}
                >
                  Price
                </th>
                <th
                  scope="col"
                  className={cn(
                    "text-center font-semibold text-on-surface",
                    isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                  )}
                >
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => {
                const isAmountMode = item.entryMode === "amount";
                const rawDerived = formatDerivedWeightLabel(item.quantity);
                return (
                  <tr
                    key={item.id}
                    className="border-b border-on-surface last:border-b-0"
                  >
                    <td
                      className={cn(
                        "border-r border-on-surface text-center align-top tabular-nums whitespace-nowrap",
                        isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                        isVoided && "text-on-surface-variant line-through",
                      )}
                    >
                      {isAmountMode ? (
                        <>
                          <span aria-hidden="true">~{rawDerived}</span>
                          <span className="sr-only">about {rawDerived}</span>
                        </>
                      ) : (
                        formatInvoiceQuantity(item.quantity, item.unit)
                      )}
                    </td>
                    <td
                      className={cn(
                        "border-r border-on-surface align-top",
                        isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                      )}
                    >
                      <div className="flex flex-col">
                        <span
                          className={cn(
                            "break-words malayalam-text",
                            isVoided
                              ? "text-on-surface-variant line-through"
                              : "text-on-surface",
                          )}
                        >
                          {item.productName}
                        </span>
                        {item.variants && item.variants.length > 0 && (
                          <span className="break-words text-label-sm text-on-surface-variant malayalam-text">
                            {item.variants.join(", ")}
                          </span>
                        )}
                        {isAmountMode && (
                          <span className="text-label-sm text-on-surface-variant tabular-nums">
                            {item.actualWeightG != null
                              ? `Amount entry • weighed ${formatDerivedWeightLabel(item.actualWeightG)}`
                              : "Amount entry (est. weight)"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={cn(
                        "border-r border-on-surface text-center align-top tabular-nums whitespace-nowrap",
                        isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                        isVoided && "text-on-surface-variant line-through",
                      )}
                    >
                      {formatRate(item.unitPricePaise, item.unit)}
                    </td>
                    <td
                      className={cn(
                        "text-center align-top font-medium tabular-nums whitespace-nowrap",
                        isThermal ? "px-1.5 py-2 text-label-sm" : "px-sm py-sm text-body-md",
                        isVoided
                          ? "text-on-surface-variant line-through"
                          : "text-on-surface",
                      )}
                    >
                      {formatPaise(item.lineTotalPaise)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Bottom Split: Payment Info (left) & Bordered Totals Table (right) */}
        <section
          aria-label="Invoice totals"
          className={cn(
            "grid items-start gap-md",
            isThermal ? "grid-cols-1" : "grid-cols-1 min-[360px]:grid-cols-2",
          )}
        >
          <div className="flex min-w-0 flex-col gap-xs">
            <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface">
              PAYMENT DETAILS :
            </span>
            <span className="break-words text-title-md font-bold text-on-surface malayalam-text">
              {invoice.storeName}
            </span>
            <span className="break-words text-body-md text-on-surface malayalam-text">
              Mode: {formatPaymentMode(invoice.paymentMode)} • Staff:{" "}
              {invoice.staffName}
            </span>
            {(invoice.storeAddress?.trim() || invoice.storePhone?.trim()) && (
              <span className="break-words text-label-sm text-on-surface-variant malayalam-text">
                {[
                  invoice.storeAddress?.trim(),
                  invoice.storePhone?.trim()
                    ? `Ph: ${invoice.storePhone.trim()}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            )}

            {invoice.duePaise > 0 && (
              <div className="mt-xs flex items-center justify-between gap-xs rounded-button border border-danger bg-danger-container px-sm py-xs text-on-danger-container">
                <span className="inline-flex items-center gap-xs text-label-md">
                  <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isVoided ? "Removed due" : "Due this bill"}</span>
                </span>
                <span
                  className={cn(
                    "text-label-lg font-bold tabular-nums",
                    isVoided && "line-through",
                  )}
                >
                  {formatPaise(invoice.duePaise)}
                </span>
              </div>
            )}

            {invoice.customerBalancePaise !== undefined &&
              invoice.customerBalancePaise !== null &&
              invoice.customerBalancePaise > 0 &&
              !isVoided && (
                <span className="text-label-md font-semibold text-danger tabular-nums">
                  Account balance due: {formatPaise(invoice.customerBalancePaise)}
                </span>
              )}
          </div>

          <table className="w-full border-collapse border border-on-surface">
            <tbody>
              <tr className="border-b border-on-surface">
                <th
                  scope="row"
                  className="border-r border-on-surface px-sm py-sm text-left text-label-md font-semibold uppercase tracking-wide text-on-surface"
                >
                  SUBTOTAL
                </th>
                <td className="px-sm py-sm text-center text-body-md font-medium tabular-nums">
                  {formatPaise(invoice.subtotalPaise)}
                </td>
              </tr>

              {invoice.discountPaise > 0 && (
                <tr className="border-b border-on-surface">
                  <th
                    scope="row"
                    className="border-r border-on-surface px-sm py-sm text-left text-label-md font-semibold uppercase tracking-wide text-on-surface"
                  >
                    DISCOUNT
                  </th>
                  <td className="px-sm py-sm text-center text-body-md font-medium text-success tabular-nums">
                    -{formatPaise(invoice.discountPaise)}
                  </td>
                </tr>
              )}

              <tr className="border-b border-on-surface">
                <th
                  scope="row"
                  className="border-r border-on-surface px-sm py-sm text-left text-label-md font-semibold uppercase tracking-wide text-on-surface"
                >
                  PAID
                </th>
                <td className="px-sm py-sm text-center text-body-md font-medium text-success tabular-nums">
                  {formatPaise(invoice.paidPaise)}
                </td>
              </tr>

              <tr>
                <th
                  scope="row"
                  className="border-r border-on-surface px-sm py-sm text-left text-label-md font-bold uppercase tracking-wide text-on-surface"
                >
                  TOTAL PRICE
                </th>
                <td
                  className={cn(
                    "px-sm py-sm text-center text-title-lg font-bold tabular-nums",
                    isVoided
                      ? "text-on-surface-variant line-through"
                      : "text-on-surface",
                  )}
                >
                  {formatPaise(invoice.totalPaise)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Footer: BrandMark + Store Name (left) & Script Thank You (right) */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-md pt-xs",
            isThermal && "flex-col items-center text-center",
          )}
        >
          <div className="flex items-center gap-sm">
            <BrandMark variant="color" className="h-9 w-9 shrink-0" />
            <div className="flex flex-col">
              <span className="break-words text-title-md font-medium text-on-surface malayalam-text">
                {invoice.storeName}
              </span>
              {invoice.billFooter?.trim() && (
                <span className="break-words text-label-sm text-on-surface-variant malayalam-text">
                  {invoice.billFooter.trim()}
                </span>
              )}
            </div>
          </div>

          <ThankYouScript />
        </div>
      </div>

      <InvoiceStripeBar />
    </article>
  );
}
