"use client";

import { Ban, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert, Button, EmptyState, ErrorRetry } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatIstTime, getIstDateGroupLabel } from "@/lib/customers/validation";
import { formatGrams, formatPaise, formatRate } from "@/lib/format";
import type { SaleDetailData } from "@/lib/reports/queries";
import { SALE_MODE_LABELS } from "@/lib/reports/validation";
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
  serverNowIso,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const voidAlertRef = useRef<HTMLDivElement>(null);
  const focusAlertPendingRef = useRef(false);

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

  if (initialData.error) {
    return (
      <ErrorRetry
        message={initialData.error}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  if (initialData.notFound || !initialData.sale) {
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

  const sale = initialData.sale;
  const activeVoid =
    voidOverride && voidOverride.saleId === sale.id ? voidOverride : null;
  const voidedAt = activeVoid?.voidedAt ?? sale.voidedAt;
  const voidReason = activeVoid?.voidReason ?? sale.voidReason;
  const voidedByName = activeVoid?.voidedByName ?? sale.voidedByName;
  const isVoided = Boolean(voidedAt);

  const dateGroup = getIstDateGroupLabel(
    sale.createdAt,
    new Date(serverNowIso),
  );
  const timeStr = formatIstTime(sale.createdAt);

  return (
    <div className="flex flex-1 flex-col gap-md pb-md">
      {isVoided && (
        <div
          ref={voidAlertRef}
          tabIndex={-1}
          className="focus:outline-none"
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

      {/* Bill metadata */}
      <section
        aria-label="Bill information"
        className="grid grid-cols-1 gap-sm rounded-card border border-outline-variant bg-surface p-md min-[320px]:grid-cols-2"
      >
        <div className="flex min-w-0 flex-col">
          <span className="text-label-sm text-on-surface-variant">Customer</span>
          {sale.customerId ? (
            <Link
              href={`/customers/${sale.customerId}`}
              className="inline-flex min-h-touch-min items-center break-words text-title-md text-primary malayalam-text hover:underline"
            >
              {sale.customerName}
            </Link>
          ) : (
            <span className="break-words text-title-md text-on-surface malayalam-text">
              {sale.customerName}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col min-[320px]:text-right">
          <span className="text-label-sm text-on-surface-variant">Time</span>
          <span className="text-body-md text-on-surface tabular-nums">
            {dateGroup.label}
            {timeStr ? `, ${timeStr}` : ""}
          </span>
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="text-label-sm text-on-surface-variant">Staff</span>
          <span className="break-words text-body-md text-on-surface malayalam-text">
            {sale.staffName}
          </span>
        </div>
        <div className="flex min-w-0 flex-col min-[320px]:text-right">
          <span className="text-label-sm text-on-surface-variant">
            Payment mode
          </span>
          <span className="text-title-md text-on-surface">
            {SALE_MODE_LABELS[sale.paymentMode] ?? sale.paymentMode}
          </span>
        </div>
      </section>

      {/* Line items */}
      <section
        aria-label="Bill items"
        className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md"
      >
        <h2 className="text-title-md text-on-surface">Items</h2>
        <ul className="divide-y divide-outline-variant">
          {sale.items.map((item) => {
            const qtyLabel =
              item.unit === "kg"
                ? formatGrams(item.quantity)
                : `${item.quantity} ${item.unit}`;
            const metaParts: string[] = [];
            if (item.variants.length > 0) {
              metaParts.push(item.variants.join(", "));
            }
            metaParts.push(
              `${qtyLabel} × ${formatRate(item.unitPricePaise, item.unit)}`,
            );
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-sm py-sm"
              >
                <div className="flex min-w-[10rem] flex-1 flex-col">
                  <span
                    className={cn(
                      "break-words text-title-md malayalam-text",
                      isVoided
                        ? "text-on-surface-variant line-through"
                        : "text-on-surface",
                    )}
                  >
                    {item.productName}
                  </span>
                  <span className="break-words text-body-md text-on-surface-variant tabular-nums malayalam-text">
                    {metaParts.join(" • ")}
                  </span>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-title-md tabular-nums",
                    isVoided
                      ? "text-on-surface-variant line-through"
                      : "text-on-surface",
                  )}
                >
                  {formatPaise(item.lineTotalPaise)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Totals & Due */}
      <section
        aria-label="Bill totals"
        className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-sm text-body-md">
          <span className="text-on-surface-variant">Subtotal</span>
          <span className="tabular-nums">{formatPaise(sale.subtotalPaise)}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-sm text-body-md">
          <span className="text-on-surface-variant">Discount</span>
          <span className="tabular-nums">{formatPaise(sale.discountPaise)}</span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-sm border-t border-outline-variant pt-sm">
          <span className="text-title-lg text-on-surface">Total</span>
          <span
            className={cn(
              "text-display-lg tabular-nums",
              isVoided
                ? "text-on-surface-variant line-through"
                : "text-on-surface",
            )}
          >
            {formatPaise(sale.totalPaise)}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-sm text-body-md">
          <span className="text-on-surface-variant">Paid</span>
          <span className="text-title-md text-success tabular-nums">
            {formatPaise(sale.paidPaise)}
          </span>
        </div>
        {sale.duePaise > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-sm rounded-button border border-danger bg-danger-container px-md py-sm text-on-danger-container">
            <span className="inline-flex items-center gap-xs text-label-lg">
              <Wallet className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{isVoided ? "Removed due" : "Due"}</span>
            </span>
            <span
              className={cn(
                "text-title-lg tabular-nums",
                isVoided && "line-through",
              )}
            >
              {formatPaise(sale.duePaise)}
            </span>
          </div>
        )}
      </section>

      {/* Permission-gated Void sale action */}
      {canVoid && !isVoided && (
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
