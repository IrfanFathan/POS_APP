"use client";

import {
  ArrowRight,
  Banknote,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  OrderStatusBadge,
  WaitTimeBadge,
} from "@/components/orders/OrderBadges";
import { OrderCollectPaymentSheet } from "@/components/orders/OrderCollectPaymentSheet";
import {
  Button,
  EmptyState,
  ErrorRetry,
  SegmentedControl,
  TextField,
} from "@/components/ui";
import { formatIstTime, formatPaise } from "@/lib/format";
import type { OrderSummaryView, StoreOrderSettings } from "@/lib/orders/queries";
import { buildWhatsAppOrderReadyUrl } from "@/lib/orders/validation";
import type { SellCustomer } from "@/lib/sales/queries";

type Props = {
  initialOrders: OrderSummaryView[];
  customers: SellCustomer[];
  settings: StoreOrderSettings;
  initialError: string | null;
  canDiscount: boolean;
};

type TabKey = "ready" | "prep" | "history";

export function PaymentPendingClient({
  initialOrders,
  customers,
  settings,
  initialError,
  canDiscount,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tab, setTab] = useState<TabKey>("ready");
  const [query, setQuery] = useState("");
  const [collectOrder, setCollectOrder] = useState<OrderSummaryView | null>(
    null,
  );

  const counts = useMemo(() => {
    let ready = 0;
    let prep = 0;
    let history = 0;
    for (const o of initialOrders) {
      if (o.status === "ready") ready++;
      else if (o.status === "new" || o.status === "preparing") prep++;
      else history++;
    }
    return { ready, prep, history };
  }, [initialOrders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const numericQ = q.replace(/^t-?/i, "");

    return initialOrders.filter((order) => {
      if (tab === "ready" && order.status !== "ready") return false;
      if (tab === "prep" && order.status !== "new" && order.status !== "preparing") {
        return false;
      }
      if (
        tab === "history" &&
        order.status !== "completed" &&
        order.status !== "cancelled"
      ) {
        return false;
      }

      if (!q) return true;
      return (
        order.tokenNumber.toLowerCase().includes(q) ||
        String(order.tokenNo) === numericQ ||
        order.customerName.toLowerCase().includes(q) ||
        (order.customerPhone ?? "").includes(q) ||
        (order.billNumber ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialOrders, query, tab]);

  if (initialError) {
    return (
      <ErrorRetry
        message={initialError}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <SegmentedControl
          label="Pending orders view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "ready", label: `Ready (${counts.ready})` },
            { value: "prep", label: `In Prep (${counts.prep})` },
            { value: "history", label: `Done (${counts.history})` },
          ]}
        />

        <Button
          type="button"
          variant="outlined"
          isLoading={isPending}
          loadingText="Refreshing..."
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={() => startTransition(() => router.refresh())}
        >
          Refresh
        </Button>
      </div>

      <TextField
        label="Search token or customer"
        placeholder="Search T-12, 12, or customer name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        leftAdornment={<Search className="h-4 w-4" aria-hidden="true" />}
      />

      {filteredOrders.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-7 w-7" />}
          title={
            tab === "ready"
              ? "No orders waiting for payment"
              : tab === "prep"
                ? "No orders in preparation"
                : "No completed or cancelled orders today"
          }
          description="Orders move from New -> Preparing -> Ready before payment."
          action={
            <Link
              href="/orders/queue"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button border border-outline bg-surface px-lg py-sm text-label-lg text-on-surface hover:bg-surface-container"
            >
              Open Butcher Queue
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-sm">
          {filteredOrders.map((order) => {
            const readyWaUrl =
              order.status === "ready"
                ? buildWhatsAppOrderReadyUrl({
                    phone: order.customerPhone,
                    storeName: settings.storeName,
                    tokenNo: order.tokenNo,
                    customerName: order.customerName,
                    totalPaise: order.totalPaise,
                    readyTemplate: settings.whatsappReadyTemplate,
                  })
                : null;
            const hasFinalWeights = order.items.some(
              (item) => item.finalQuantity !== null,
            );

            return (
              <article
                key={order.id}
                className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm transition-shadow duration-state-change hover:shadow-card-float"
              >
                <div className="flex flex-wrap items-center justify-between gap-xs">
                  <div className="flex items-center gap-sm">
                    <span className="text-headline-md text-primary tabular-nums">
                      {order.tokenNumber}
                    </span>
                    <OrderStatusBadge status={order.status} />
                  </div>

                  {order.status !== "completed" &&
                  order.status !== "cancelled" ? (
                    <WaitTimeBadge
                      createdAtIso={order.createdAt}
                      warnMinutes={settings.warnMinutes}
                      urgentMinutes={settings.urgentMinutes}
                    />
                  ) : (
                    <span className="text-label-md text-on-surface-variant tabular-nums">
                      {formatIstTime(order.createdAt)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-sm">
                  <div className="flex flex-col">
                    <span className="text-title-md text-on-surface malayalam-text">
                      {order.customerName}
                    </span>
                    <span className="text-body-md text-on-surface-variant">
                      {order.items.length}{" "}
                      {order.items.length === 1 ? "item" : "items"} •{" "}
                      {hasFinalWeights
                        ? "Final weight entered"
                        : "Planned weight"}
                    </span>
                  </div>
                  <span className="text-headline-md text-on-surface tabular-nums">
                    {formatPaise(order.totalPaise)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-sm pt-xs">
                  {order.status === "ready" && (
                    <Button
                      type="button"
                      variant="commit"
                      leftIcon={<Banknote className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setCollectOrder(order)}
                      className="flex-1"
                    >
                      Collect payment
                    </Button>
                  )}

                  {readyWaUrl && (
                    <a
                      href={readyWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-touch-min items-center justify-center gap-xs rounded-button border border-success bg-surface px-md py-sm text-label-lg text-success transition-colors duration-state-change hover:bg-success-container"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Order ready</span>
                    </a>
                  )}

                  {order.status === "completed" && order.saleId && (
                    <Link
                      href={`/reports/sales/${order.saleId}`}
                      className="inline-flex min-h-touch-min flex-1 items-center justify-center gap-xs rounded-button border border-outline bg-surface px-md py-sm text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container"
                    >
                      <span>Bill {order.billNumber}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}

                  <Link
                    href={`/orders/${order.id}`}
                    className="inline-flex min-h-touch-min items-center justify-center gap-xs rounded-button border border-outline bg-surface px-md py-sm text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container"
                  >
                    <span>Details</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <OrderCollectPaymentSheet
        isOpen={Boolean(collectOrder)}
        order={collectOrder}
        customers={customers}
        canDiscount={canDiscount}
        storeBranding={{
          storeName: settings.storeName,
          storeAddress: settings.storeAddress,
          storePhone: settings.storePhone,
          billHeader: settings.billHeader,
          billFooter: settings.billFooter,
        }}
        onClose={() => setCollectOrder(null)}
        onOrderConflict={() => startTransition(() => router.refresh())}
      />
    </div>
  );
}

