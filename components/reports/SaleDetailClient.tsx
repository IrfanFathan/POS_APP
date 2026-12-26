"use client";

import { Ban } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { InvoicePrintActions } from "@/components/invoice/InvoicePrintActions";
import { InvoiceTemplate } from "@/components/invoice/InvoiceTemplate";
import { Alert, Button, EmptyState, ErrorRetry } from "@/components/ui";
import { formatPaise } from "@/lib/format";
import {
  readSavedPaperSize,
  type InvoiceData,
  type InvoicePaperSize,
} from "@/lib/invoice/template";
import type { SaleDetailData } from "@/lib/reports/queries";
import { VoidSaleSheet } from "./VoidSaleSheet";

type Props = {
  initialData: SaleDetailData;
  canVoid: boolean;
  currentStaffName: string;
  serverNowIso: string;
};

export function SaleDetailClient({
  initialData,
  canVoid,
  currentStaffName,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const voidAlertRef = useRef<HTMLDivElement>(null);
  const focusAlertPendingRef = useRef(false);

  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(() =>
    readSavedPaperSize(),
  );
  const [voidSheetOpen, setVoidSheetOpen] = useState(false);
  const [voidOverride, setVoidOverride] = useState<{
    saleId: string;
    voidedAt: string;
    voidReason: string;
    voidedByName: string;
    reversedDuePaise: number;
  } | null>(null);

  useEffect(() => {
    if (focusAlertPendingRef.current && voidAlertRef.current) {
      focusAlertPendingRef.current = false;
      voidAlertRef.current.focus();
    }
  });

  const sale = initialData.sale;
  const activeVoid =
    sale && voidOverride && voidOverride.saleId === sale.id
      ? voidOverride
      : null;
  const voidedAt = activeVoid?.voidedAt ?? sale?.voidedAt ?? null;
  const voidReason = activeVoid?.voidReason ?? sale?.voidReason ?? null;
  const voidedByName = activeVoid?.voidedByName ?? sale?.voidedByName ?? null;
  const isVoided = Boolean(voidedAt);

  const invoice: InvoiceData | null = useMemo(() => {
    if (!sale) return null;
    return {
      billNumber: sale.billNumber,
      createdAt: sale.createdAt,
      storeName: sale.storeName ?? "Chicken Shop POS",
      storeAddress: sale.storeAddress,
      storePhone: sale.storePhone,
      billHeader: sale.billHeader,
      billFooter: sale.billFooter,
      whatsappTemplate: sale.whatsappTemplate,
      staffName: sale.staffName,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone ?? null,
      customerBalancePaise: sale.customerBalancePaise,
      paymentMode: sale.paymentMode,
      subtotalPaise: sale.subtotalPaise,
      discountPaise: sale.discountPaise,
      totalPaise: sale.totalPaise,
      paidPaise: sale.paidPaise,
      duePaise: sale.duePaise,
      voidInfo: voidedAt
        ? {
            voidedAt,
            voidReason,
            voidedByName,
          }
        : null,
      items: sale.items.map((item) => ({
        id: item.id,
        productName: item.productName,
        unit: item.unit,
        unitPricePaise: item.unitPricePaise,
        entryMode: item.entryMode,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
        variants: item.variants,
        actualWeightG: item.actualWeightG ?? null,
      })),
    };
  }, [sale, voidedAt, voidReason, voidedByName]);

  if (initialData.error) {
    return (
      <ErrorRetry
        message={initialData.error}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  if (initialData.notFound || !sale || !invoice) {
    return (
      <EmptyState
        title="Bill not found"
        description="This bill does not exist in your store."
        action={
          <Link
            href="/reports/sales"
            className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl text-label-lg text-on-primary"
          >
            Back to sales log
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-md pb-md print:max-w-full print:p-0">
      {isVoided && (
        <div
          ref={voidAlertRef}
          tabIndex={-1}
          className="no-print focus:outline-none print:hidden"
        >
          <Alert variant="danger" title="This bill is voided">
            <p className="break-words malayalam-text">
              Reason: {voidReason || "Not specified"}
              {voidedByName ? ` • By ${voidedByName}` : ""}
            </p>
            {activeVoid && activeVoid.reversedDuePaise > 0 && (
              <p className="mt-xs tabular-nums">
                Removed {formatPaise(activeVoid.reversedDuePaise)} from
                customer&apos;s due.
              </p>
            )}
          </Alert>
        </div>
      )}

      {/* Quick link to customer profile */}
      {sale.customerId && (
        <div className="no-print flex items-center justify-between rounded-card border border-outline-variant bg-surface px-md py-xs print:hidden">
          <span className="text-label-md text-on-surface-variant">
            Customer account
          </span>
          <Link
            href={`/customers/${sale.customerId}`}
            className="inline-flex min-h-touch-min items-center text-label-lg text-primary-active malayalam-text hover:underline"
          >
            {sale.customerName}
          </Link>
        </div>
      )}

      {/* Canonical Invoice Template (reprint & PDF target) */}
      <InvoiceTemplate invoice={invoice} paperSize={paperSize} />

      {/* Print, Save PDF, Paper Size, Copy & WhatsApp Re-share */}
      <InvoicePrintActions
        invoice={invoice}
        paperSize={paperSize}
        onPaperSizeChange={setPaperSize}
        showWhatsApp={Boolean(sale.customerId)}
        whatsAppDisabledHint="No phone number saved"
        compact
      />

      {/* Permission-gated Void sale action */}
      {canVoid && !isVoided && (
        <div className="no-print print:hidden">
          <Button
            type="button"
            variant="outlined-danger"
            size="lg"
            fullWidth
            leftIcon={<Ban className="h-5 w-5" aria-hidden="true" />}
            onClick={() => setVoidSheetOpen(true)}
          >
            Void sale
          </Button>
        </div>
      )}

      <VoidSaleSheet
        isOpen={voidSheetOpen}
        saleId={sale.id}
        billNumber={sale.billNumber}
        duePaise={sale.duePaise}
        onClose={() => setVoidSheetOpen(false)}
        onVoided={(result) => {
          focusAlertPendingRef.current = true;
          setVoidOverride({
            saleId: result.saleId,
            voidedAt: result.voidedAt,
            voidReason: result.voidReason,
            voidedByName: currentStaffName,
            reversedDuePaise: result.reversedDuePaise,
          });
          setVoidSheetOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
