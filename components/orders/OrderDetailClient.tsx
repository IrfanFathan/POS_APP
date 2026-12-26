"use client";

import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  MessageCircle,
  Play,
  RefreshCw,
  Scale,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CancelOrderDialog } from "@/components/orders/CancelOrderDialog";
import {
  OrderStatusBadge,
  WaitTimeBadge,
} from "@/components/orders/OrderBadges";
import { OrderCollectPaymentSheet } from "@/components/orders/OrderCollectPaymentSheet";
import { OrderWeightSheet } from "@/components/orders/OrderWeightSheet";
import { Alert, Button, ErrorRetry } from "@/components/ui";
import { formatIstTime, formatPaise, formatRate, type OrderStatus } from "@/lib/format";
import type {
  OrderEventView,
  OrderItemView,
  OrderSummaryView,
  StoreOrderSettings,
} from "@/lib/orders/queries";
import {
  buildWhatsAppOrderReadyUrl,
  formatOrderItemQuantitiesSummary,
} from "@/lib/orders/validation";
import type { SellCustomer } from "@/lib/sales/queries";

type Props = {
  initialOrder: OrderSummaryView | null;
  initialEvents: OrderEventView[];
  customers: SellCustomer[];
  settings: StoreOrderSettings;
  notFound: boolean;
  initialError: string | null;
  canMarkReady: boolean;
  canEditWeight: boolean;
  canCancelNew: boolean;
  canCancelPostPrep: boolean;
  canDiscount: boolean;
};

export function OrderDetailClient({
  initialOrder,
  initialEvents,
  customers,
  settings,
  notFound,
  initialError,
  canMarkReady,
  canEditWeight,
  canCancelNew,
  canCancelPostPrep,
  canDiscount,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const mutatingRef = useRef(false);

  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  const [weightItem, setWeightItem] = useState<OrderItemView | null>(null);
  const [weightSaving, setWeightSaving] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [weightCanRetry, setWeightCanRetry] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelCanRetry, setCancelCanRetry] = useState(false);

  const [collectOpen, setCollectOpen] = useState(false);
  const [patchedOrder, setPatchedOrder] = useState<OrderSummaryView | null>(
    null,
  );

  if (initialError) {
    return (
      <ErrorRetry
        message={initialError}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  if (notFound || !initialOrder) {
    return (
      <Alert variant="info">
        Order not found. It may belong to another store.
      </Alert>
    );
  }

  const order =
    patchedOrder &&
    patchedOrder.id === initialOrder.id &&
    patchedOrder.version > initialOrder.version
      ? patchedOrder
      : initialOrder;
  const isActive =
    order.status === "new" ||
    order.status === "preparing" ||
    order.status === "ready";

  const canCancelThisOrder =
    order.status === "new" ? canCancelNew : canCancelPostPrep;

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

  async function handleStatusChange(
    toStatus: Extract<OrderStatus, "preparing" | "ready">,
  ) {
    if (mutatingRef.current || !canMarkReady) return;
    mutatingRef.current = true;
    setBusyAction(true);
    setActionError(null);
    setIsConflict(false);

    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: order.version,
          toStatus,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        order?: { status: OrderStatus; version: number };
        error?: string;
      };
      if (!response.ok) {
        if (response.status === 409) setIsConflict(true);
        setActionError(body.error ?? "Could not update order status.");
        return;
      }
      if (body.order) {
        setPatchedOrder({
          ...order,
          status: body.order.status,
          version: body.order.version,
        });
      }
      startTransition(() => router.refresh());
    } catch {
      setActionError("Network error. Check your internet and try again.");
    } finally {
      mutatingRef.current = false;
      setBusyAction(false);
    }
  }

  async function handleSaveWeight(orderItemId: string, finalQuantity: number) {
    if (weightSaving) return;
    setWeightSaving(true);
    setWeightError(null);
    setWeightCanRetry(false);

    try {
      const response = await fetch(`/api/orders/${order.id}/weights`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: order.version,
          weights: [{ orderItemId, finalQuantity }],
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        order?: {
          version: number;
          subtotal_paise: number;
          total_paise: number;
        };
        error?: string;
      };
      if (!response.ok) {
        setWeightError(body.error ?? "Could not save weight.");
        setWeightCanRetry(response.status >= 500);
        if (response.status === 409) {
          setIsConflict(true);
          startTransition(() => router.refresh());
        }
        return;
      }
      if (body.order) {
        setPatchedOrder({
          ...order,
          version: body.order.version,
          subtotalPaise: body.order.subtotal_paise,
          totalPaise: body.order.total_paise,
          items: order.items.map((it) =>
            it.id === orderItemId ? { ...it, finalQuantity } : it,
          ),
        });
      }
      setWeightItem(null);
      startTransition(() => router.refresh());
    } catch {
      setWeightError("Network error. Could not save weight.");
      setWeightCanRetry(true);
    } finally {
      setWeightSaving(false);
    }
  }

  async function handleCancelConfirm(reason: string, isWaste: boolean) {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    setCancelCanRetry(false);

    try {
      const response = await fetch(`/api/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: order.version,
          reason,
          isWaste,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setCancelError(body.error ?? "Could not cancel order.");
        setCancelCanRetry(response.status >= 500);
        if (response.status === 409) {
          setIsConflict(true);
          startTransition(() => router.refresh());
        }
        return;
      }
      setCancelOpen(false);
      startTransition(() => router.refresh());
    } catch {
      setCancelError("Network error. Could not cancel order.");
      setCancelCanRetry(true);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-md">
      {actionError && (
        <div className="flex flex-col gap-xs">
          <Alert variant={isConflict ? "info" : "danger"}>
            {actionError}
          </Alert>
          <Button
            type="button"
            variant="outlined"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => {
              setActionError(null);
              setIsConflict(false);
              startTransition(() => router.refresh());
            }}
          >
            Reload order
          </Button>
        </div>
      )}

      {/* Header Summary Card */}
      <section className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <div className="flex items-center gap-sm">
            <span className="text-display-lg text-primary tabular-nums">
              {order.tokenNumber}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>

          {isActive ? (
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

        <div className="flex flex-wrap items-center justify-between gap-sm text-body-md">
          <span className="font-semibold text-on-surface malayalam-text">
            {order.customerName}
            {order.customerPhone ? ` • +91 ${order.customerPhone}` : ""}
          </span>
          <span className="text-on-surface-variant">
            Taken by {order.createdByName}
          </span>
        </div>

        {order.notes && (
          <p className="rounded-sm bg-surface-container px-sm py-xs text-body-md text-on-surface malayalam-text">
            Note: {order.notes}
          </p>
        )}

        {order.status === "cancelled" && (
          <Alert variant="danger">
            Cancelled: {order.cancelReason}
            {order.isWaste ? " • Marked as meat waste" : ""}
          </Alert>
        )}

        {order.status === "completed" && order.saleId && (
          <div className="flex flex-wrap items-center justify-between gap-sm rounded-button bg-success-container px-md py-sm text-on-success-container">
            <span className="text-label-lg">
              Completed as Bill {order.billNumber}
            </span>
            <Link
              href={`/sell/thank-you/${order.saleId}`}
              className="inline-flex items-center gap-xs text-label-lg underline"
            >
              <span>View receipt</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>

      {/* Items & Weights Card */}
      <section className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-title-md text-on-surface">Items &amp; weights</h2>
          <span className="text-label-sm text-on-surface-variant">
            Snapshot order prices
          </span>
        </div>

        <ul className="divide-y divide-hairline-soft">
          {order.items.map((item) => (
            <li key={item.id} className="flex flex-col gap-xs py-sm">
              <div className="flex items-start justify-between gap-sm">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-title-md text-on-surface malayalam-text">
                    {item.productName}
                  </span>
                  {item.variants.length > 0 && (
                    <span className="text-label-md text-on-surface-variant malayalam-text">
                      {item.variants.join(" • ")}
                    </span>
                  )}
                  <span className="text-body-md text-on-surface-variant tabular-nums">
                    {formatRate(item.unitPricePaise, item.unit)} •{" "}
                    {formatOrderItemQuantitiesSummary(item)}
                  </span>
                  {item.pricingBasis === "live_weight" && (
                    <span className="text-label-sm text-on-surface-variant">
                      Billed on live weight
                    </span>
                  )}
                </div>

                <span className="shrink-0 text-title-md text-on-surface tabular-nums">
                  {formatPaise(item.lineTotalPaise)}
                </span>
              </div>

              {isActive && canEditWeight && (
                <div>
                  <Button
                    type="button"
                    variant="outlined"
                    leftIcon={<Scale className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setWeightError(null);
                      setWeightCanRetry(false);
                      setWeightItem(item);
                    }}
                  >
                    {item.finalQuantity !== null
                      ? "Edit final weight"
                      : "Enter final weight"}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between border-t border-outline-variant pt-sm">
          <span className="text-title-md text-on-surface-variant">
            Order total
          </span>
          <span
            aria-live="polite"
            className="text-headline-md text-on-surface tabular-nums"
          >
            {formatPaise(order.totalPaise)}
          </span>
        </div>
      </section>

      {/* Primary Action Panel */}
      {isActive && (
        <section className="flex flex-col gap-sm">
          {order.status === "new" && canMarkReady && (
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={busyAction}
              loadingText="Updating..."
              leftIcon={<Play className="h-5 w-5" aria-hidden="true" />}
              onClick={() => void handleStatusChange("preparing")}
            >
              Start preparing
            </Button>
          )}

          {(order.status === "new" || order.status === "preparing") &&
            canMarkReady && (
              <Button
                type="button"
                variant="commit"
                size="lg"
                fullWidth
                isLoading={busyAction}
                loadingText="Updating..."
                leftIcon={
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                }
                onClick={() => void handleStatusChange("ready")}
              >
                Mark ready
              </Button>
            )}

          {order.status === "ready" && (
            <>
              <Button
                type="button"
                variant="commit"
                size="lg"
                fullWidth
                leftIcon={<Banknote className="h-5 w-5" aria-hidden="true" />}
                onClick={() => setCollectOpen(true)}
              >
                Complete &amp; pay
              </Button>

              {readyWaUrl ? (
                <a
                  href={readyWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-touch-min w-full items-center justify-center gap-xs rounded-button border border-success bg-surface px-lg py-sm text-label-lg text-success hover:bg-success-container"
                >
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  <span>Send ready on WhatsApp</span>
                </a>
              ) : (
                <Button
                  type="button"
                  variant="outlined"
                  fullWidth
                  disabled
                  disabledHint="Add a customer phone number to send Order Ready on WhatsApp"
                  leftIcon={
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  }
                >
                  Send ready on WhatsApp
                </Button>
              )}
            </>
          )}

          {canCancelThisOrder && (
            <Button
              type="button"
              variant="outlined-danger"
              fullWidth
              leftIcon={<Trash2 className="h-5 w-5" aria-hidden="true" />}
              onClick={() => {
                setCancelError(null);
                setCancelCanRetry(false);
                setCancelOpen(true);
              }}
            >
              Cancel order
            </Button>
          )}
        </section>
      )}

      {/* Audit Timeline */}
      <section className="flex flex-col gap-xs rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <h2 className="text-title-md text-on-surface">Order history</h2>
        <ul className="divide-y divide-hairline-soft text-body-md">
          {initialEvents.map((ev) => (
            <li
              key={ev.id}
              className="flex items-start justify-between gap-sm py-xs"
            >
              <div className="flex flex-col">
                <span className="font-semibold text-on-surface">
                  {ev.eventType.replace("_", " ")} ({ev.toStatus})
                </span>
                <span className="text-on-surface-variant">
                  By {ev.staffName}
                  {ev.reason ? ` • ${ev.reason}` : ""}
                </span>
              </div>
              <span className="shrink-0 text-label-sm text-on-surface-variant tabular-nums">
                {formatIstTime(ev.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <OrderWeightSheet
        isOpen={Boolean(weightItem)}
        item={weightItem}
        saving={weightSaving}
        error={weightError}
        canRetry={weightCanRetry}
        onClose={() => {
          if (!weightSaving) setWeightItem(null);
        }}
        onSave={(orderItemId, finalQuantity) =>
          void handleSaveWeight(orderItemId, finalQuantity)
        }
      />

      <CancelOrderDialog
        isOpen={cancelOpen}
        tokenNumber={order.tokenNumber}
        orderStatus={order.status}
        cancelling={cancelling}
        error={cancelError}
        canRetry={cancelCanRetry}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason, isWaste) => void handleCancelConfirm(reason, isWaste)}
      />

      <OrderCollectPaymentSheet
        isOpen={collectOpen}
        order={order}
        customers={customers}
        canDiscount={canDiscount}
        storeBranding={{
          storeName: settings.storeName,
          storeAddress: settings.storeAddress,
          storePhone: settings.storePhone,
          billHeader: settings.billHeader,
          billFooter: settings.billFooter,
        }}
        onClose={() => setCollectOpen(false)}
        onOrderConflict={() => startTransition(() => router.refresh())}
      />
    </div>
  );
}
