"use client";

import { CheckCircle2, ShoppingCart, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { InvoicePrintActions } from "@/components/invoice/InvoicePrintActions";
import { InvoiceTemplate } from "@/components/invoice/InvoiceTemplate";
import { formatIstTime, formatPaise, formatPaymentMode } from "@/lib/format";
import {
  readSavedPaperSize,
  type InvoiceData,
  type InvoicePaperSize,
} from "@/lib/invoice/template";
import type { SaleReceipt } from "@/lib/sales/queries";

type Props = {
  receipt: SaleReceipt;
};

export function ThankYouClient({ receipt }: Props) {
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(() =>
    readSavedPaperSize(),
  );

  const invoice: InvoiceData = useMemo(
    () => ({
      billNumber: receipt.billNumber,
      createdAt: receipt.createdAt,
      storeName: receipt.storeName,
      storeAddress: receipt.storeAddress,
      storePhone: receipt.storePhone,
      billHeader: receipt.billHeader,
      billFooter: receipt.billFooter,
      whatsappTemplate: receipt.whatsappTemplate,
      staffName: receipt.staffName,
      customerName: receipt.customerName,
      customerPhone: receipt.customerPhone,
      customerBalancePaise: receipt.customerBalancePaise,
      paymentMode: receipt.paymentMode,
      subtotalPaise: receipt.subtotalPaise,
      discountPaise: receipt.discountPaise,
      totalPaise: receipt.totalPaise,
      paidPaise: receipt.paidPaise,
      duePaise: receipt.duePaise,
      items: receipt.items.map((item) => ({
        id: item.id,
        productName: item.productName,
        unit: item.unit,
        unitPricePaise: item.unitPricePaise,
        entryMode: item.entryMode,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
        variants: item.options?.variants,
        actualWeightG: item.options?.actual_weight_g ?? null,
      })),
    }),
    [receipt],
  );

  const isWalkIn = receipt.customerId === null;
  const timeLabel = formatIstTime(receipt.createdAt);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-surface-container-low md:max-w-3xl lg:max-w-5xl print:bg-surface">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center gap-lg px-lg py-xl pb-[calc(8.5rem+env(safe-area-inset-bottom))] text-center md:max-w-lg print:max-w-full print:p-0">
        {/* Celebratory confirmation banner (hidden when printing/PDF so only canonical invoice prints) */}
        <div className="no-print flex w-full flex-col items-center gap-md rounded-lg border border-outline-variant bg-surface p-lg shadow-card-float print:hidden">
          <span
            aria-hidden="true"
            className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-success-container text-success"
          >
            <CheckCircle2 className="h-10 w-10" />
          </span>

          <div className="flex flex-col items-center gap-xs">
            <h1 className="text-headline-lg text-on-surface">Sale complete</h1>
            <p className="text-title-lg text-on-surface-variant malayalam-text">
              {receipt.customerName}
            </p>
            <p className="mt-xs text-display-lg text-on-surface tabular-nums">
              {formatPaise(receipt.totalPaise)}
            </p>

            <div className="mt-sm flex flex-wrap items-center justify-center gap-sm border-t border-hairline-soft pt-sm">
              <span className="rounded-chip bg-primary-container px-md py-xs text-label-md text-on-primary-container">
                {formatPaymentMode(receipt.paymentMode)}
              </span>
              <span className="text-body-md text-on-surface-variant tabular-nums">
                Bill {receipt.billNumber}
                {timeLabel ? ` • ${timeLabel}` : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Red due card when Credit or Partial payment leaves balance due */}
        {receipt.duePaise > 0 && (
          <section
            aria-label="Outstanding balance"
            className="no-print flex w-full items-center gap-md rounded-card border border-danger bg-danger-container p-lg text-left text-on-danger-container print:hidden"
          >
            <Wallet className="h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="flex min-w-0 flex-col">
              <span className="text-title-md font-semibold tabular-nums">
                Due {formatPaise(receipt.duePaise)}
              </span>
              <span className="text-body-md tabular-nums">
                {receipt.customerBalancePaise === null
                  ? "Balance unavailable right now"
                  : `New balance: ${formatPaise(receipt.customerBalancePaise)} due`}
              </span>
            </div>
          </section>
        )}

        {/* Unified WhatsApp, Print / Save PDF, Paper Size, and Copy controls */}
        <InvoicePrintActions
          invoice={invoice}
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          showWhatsApp={!isWalkIn}
          whatsAppDisabledHint="No phone number saved"
        />

        {/* Single Canonical Invoice Template (visible preview + full print/PDF target) */}
        <InvoiceTemplate invoice={invoice} paperSize={paperSize} />
      </main>

      <footer className="no-print fixed bottom-0 left-0 right-0 z-20 w-full border-t border-outline-variant bg-surface px-lg py-md safe-bottom-bar print:hidden">
        <div className="mx-auto w-full max-w-md md:max-w-lg">
          <Link
            href="/sell"
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary malayalam-text hover:bg-primary-active"
          >
            <ShoppingCart className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>New Sale</span>
          </Link>
        </div>
      </footer>
    </div>
  );
}
