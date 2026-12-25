"use client";

import {
  CheckCircle2,
  MessageCircle,
  Printer,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui";
import { formatIstTime, formatPaise, formatPaymentMode } from "@/lib/format";
import type { SaleReceipt } from "@/lib/sales/queries";
import { buildWhatsAppBillUrl } from "@/lib/sales/validation";

type Props = {
  receipt: SaleReceipt;
};

export function ThankYouClient({ receipt }: Props) {
  const whatsappUrl = useMemo(
    () =>
      buildWhatsAppBillUrl({
        phone: receipt.customerPhone,
        storeName: receipt.storeName,
        billNumber: receipt.billNumber,
        customerName: receipt.customerName,
        totalPaise: receipt.totalPaise,
        paidPaise: receipt.paidPaise,
        duePaise: receipt.duePaise,
        newBalancePaise: receipt.customerBalancePaise,
        items: receipt.items,
        whatsappTemplate: receipt.whatsappTemplate,
        billFooter: receipt.billFooter,
      }),
    [receipt],
  );

  const isWalkIn = receipt.customerId === null;
  const timeLabel = formatIstTime(receipt.createdAt);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-surface-container-low md:max-w-3xl lg:max-w-5xl">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-lg px-lg py-xl pb-[calc(7.5rem+env(safe-area-inset-bottom))] text-center md:max-w-lg">
        <div className="flex w-full flex-col items-center gap-md rounded-lg border border-outline-variant bg-surface p-xl shadow-card-float">
          <span
            aria-hidden="true"
            className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-success-container text-success"
          >
            <CheckCircle2 className="h-12 w-12" />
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
            className="flex w-full items-center gap-md rounded-card border border-danger bg-danger-container p-lg text-left text-on-danger-container"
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

        {/* WhatsApp & Print/Share actions */}
        <div className="flex w-full flex-col items-center gap-sm print:hidden">
          {!isWalkIn &&
            (whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button border-2 border-success bg-surface px-xl py-md text-title-md font-semibold text-success hover:bg-success-container/30"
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
                size="lg"
                fullWidth
                disabled
                disabledHint="No phone number saved"
                leftIcon={
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                }
              >
                Send bill on WhatsApp
              </Button>
            ))}

          <Button
            type="button"
            variant="outlined"
            fullWidth
            leftIcon={<Printer className="h-5 w-5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print or share bill
          </Button>
        </div>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 z-20 w-full border-t border-outline-variant bg-surface px-lg py-md safe-bottom-bar print:hidden">
        <div className="mx-auto w-full max-w-md md:max-w-lg">
          <Link
            href="/sell"
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary hover:bg-primary-active"
          >
            <ShoppingCart className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>New Sale</span>
          </Link>
        </div>
      </footer>
    </div>
  );
}
