"use client";

import {
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Play,
  RefreshCw,
  Scale,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  OrderStatusBadge,
  WaitTimeBadge,
} from "@/components/orders/OrderBadges";
import { OrderWeightSheet } from "@/components/orders/OrderWeightSheet";
import { Alert, Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { formatGrams, formatIstTime, type OrderStatus } from "@/lib/format";
import type {
  OrderItemView,
  OrderSummaryView,
  StoreOrderSettings,
} from "@/lib/orders/queries";
import { formatOrderItemQuantitiesSummary } from "@/lib/orders/validation";

type Props = {
  initialOrders: OrderSummaryView[];
  settings: StoreOrderSettings;
  initialError: string | null;
  canMarkReady: boolean;
  canEditWeight: boolean;
};

type FilterKey = "all" | "new" | "preparing" | "ready";

export function ButcherQueueClient({
  initialOrders,
  settings,
  initialError,
  canMarkReady,
  canEditWeight,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const mutatingRef = useRef(false);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  const [weightTarget, setWeightTarget] = useState<{
    order: OrderSummaryView;
    item: OrderItemView;
  } | null>(null);
  const [weightSaving, setWeightSaving] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [weightCanRetry, setWeightCanRetry] = useState(false);
  const [patchedById, setPatchedById] = useState<
    Record<string, OrderSummaryView>
  >({});

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll server gently every 12s while page is visible and no weight sheet is open
  useEffect(() => {
    if (weightTarget) return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        startTransition(() => router.refresh());
      }
    }, 12_000);
    return () => window.clearInterval(poll);
  }, [router, weightTarget]);

  const effectiveOrders = useMemo(() => {
    return initialOrders.map((o) => {
      const patch = patchedById[o.id];
      return patch && patch.version > o.version ? patch : o;
    });
  }, [initialOrders, patchedById]);

  const counts = useMemo(() => {
    let n = 0;
    let p = 0;
    let r = 0;
    for (const o of effectiveOrders) {
      if (o.status === "new") n++;
      else if (o.status === "preparing") p++;
      else if (o.status === "ready") r++;
    }
    return { all: effectiveOrders.length, new: n, preparing: p, ready: r };
  }, [effectiveOrders]);

  const filteredOrders = useMemo(() => {
    if (filter === "all") return effectiveOrders;
    return effectiveOrders.filter((o) => o.status === filter);
  }, [filter, effectiveOrders]);

  async function handleStatusTransition(
    order: OrderSummaryView,
    toStatus: Extract<OrderStatus, "preparing" | "ready">,
  ) {
    if (mutatingRef.current || !canMarkReady) return;
    mutatingRef.current = true;
    setBusyOrderId(order.id);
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
        setPatchedById((prev) => ({
          ...prev,
          [order.id]: {
            ...order,
            status: body.order!.status,
            version: body.order!.version,
          },
        }));
      }
      startTransition(() => router.refresh());
    } catch {
      setActionError("Network error. Check your internet and try again.");
    } finally {
      mutatingRef.current = false;
      setBusyOrderId(null);
    }
  }

  async function handleSaveWeight(orderItemId: string, finalQuantity: number) {
    if (!weightTarget || weightSaving) return;
    setWeightSaving(true);
    setWeightError(null);
    setWeightCanRetry(false);

    try {
      const response = await fetch(
        `/api/orders/${weightTarget.order.id}/weights`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: weightTarget.order.version,
            weights: [{ orderItemId, finalQuantity }],
          }),
        },
      );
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
          startTransition(() => router.refresh());
        }
        return;
      }
      if (body.order) {
        const targetOrder = weightTarget.order;
        setPatchedById((prev) => ({
          ...prev,
          [targetOrder.id]: {
            ...targetOrder,
            version: body.order!.version,
            subtotalPaise: body.order!.subtotal_paise,
            totalPaise: body.order!.total_paise,
            items: targetOrder.items.map((it) =>
              it.id === orderItemId ? { ...it, finalQuantity } : it,
            ),
          },
        }));
      }
      setWeightTarget(null);
      startTransition(() => router.refresh());
    } catch {
      setWeightError("Network error. Could not save weight.");
      setWeightCanRetry(true);
    } finally {
      setWeightSaving(false);
    }
  }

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
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div
          role="group"
          aria-label="Filter butcher queue"
          className="flex flex-wrap gap-xs"
        >
          <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
            All ({counts.all})
          </Chip>
          <Chip selected={filter === "new"} onClick={() => setFilter("new")}>
            New ({counts.new})
          </Chip>
          <Chip
            selected={filter === "preparing"}
            onClick={() => setFilter("preparing")}
          >
            Preparing ({counts.preparing})
          </Chip>
          <Chip
            selected={filter === "ready"}
            onClick={() => setFilter("ready")}
          >
            Ready ({counts.ready})
          </Chip>
        </div>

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
            Reload queue
          </Button>
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <EmptyState
          icon={<ChefHat className="h-7 w-7" />}
          title="No orders in queue"
          description="Open orders sent from the Sell screen appear here."
          action={
            <Link
              href="/sell"
              className="inline-flex min-h-touch-min items-center justify-center rounded-full bg-primary px-lg py-sm text-label-lg text-on-primary shadow-sm transition-colors duration-state-change hover:bg-primary-active"
            >
              Go to Sell
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-md md:grid-cols-2">
          {filteredOrders.map((order) => {
            const isBusy = busyOrderId === order.id;
            return (
              <article
                key={order.id}
                aria-label={`Order ${order.tokenNumber}`}
                className="flex flex-col justify-between gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm transition-shadow duration-state-change hover:shadow-card-float"
              >
                <div className="flex flex-col gap-sm">
                  <div className="flex flex-wrap items-center justify-between gap-xs">
                    <div className="flex items-center gap-sm">
                      <span className="text-headline-lg text-primary tabular-nums">
                        {order.tokenNumber}
                      </span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <WaitTimeBadge
                      createdAtIso={order.createdAt}
                      warnMinutes={settings.warnMinutes}
                      urgentMinutes={settings.urgentMinutes}
                      nowMs={nowMs}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-xs text-body-md text-on-surface-variant">
                    <span className="font-semibold text-on-surface malayalam-text">
                      {order.customerName}
                    </span>
                    <span className="tabular-nums">
                      {formatIstTime(order.createdAt)}
                    </span>
                  </div>

                  {order.notes && (
                    <p className="rounded-sm bg-surface-container px-sm py-xs text-body-md text-on-surface malayalam-text">
                      Note: {order.notes}
                    </p>
                  )}

                  <ul className="divide-y divide-outline-variant">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-sm py-sm"
                      >
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-title-md text-on-surface malayalam-text">
                            {item.productName}
                          </span>
                          {item.variants.length > 0 && (
                            <span className="text-label-md text-on-surface-variant">
                              {item.variants.join(" • ")}
                            </span>
                          )}
                          <span className="text-body-md text-on-surface-variant tabular-nums">
                            {formatOrderItemQuantitiesSummary(item)}
                          </span>
                        </div>

                        {canEditWeight && (
                          <Button
                            type="button"
                            variant="outlined"
                            disabled={isBusy}
                            leftIcon={
                              <Scale className="h-4 w-4" aria-hidden="true" />
                            }
                            onClick={() => {
                              setWeightError(null);
                              setWeightCanRetry(false);
                              setWeightTarget({ order, item });
                            }}
                          >
                            {item.finalQuantity !== null
                              ? item.unit === "kg"
                                ? formatGrams(item.finalQuantity)
                                : `${item.finalQuantity}`
                              : "Weigh"}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-sm border-t border-outline-variant pt-sm">
                  {order.status === "new" && canMarkReady && (
                    <Button
                      type="button"
                      variant="primary"
                      isLoading={isBusy}
                      loadingText="Starting..."
                      leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
                      onClick={() =>
                        void handleStatusTransition(order, "preparing")
                      }
                      className="flex-1"
                    >
                      Start preparing
                    </Button>
                  )}

                  {(order.status === "preparing" || order.status === "new") &&
                    canMarkReady && (
                      <Button
                        type="button"
                        variant="commit"
                        isLoading={isBusy}
                        loadingText="Marking..."
                        leftIcon={
                          <CheckCircle2
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        }
                        onClick={() =>
                          void handleStatusTransition(order, "ready")
                        }
                        className="flex-1"
                      >
                        Mark ready
                      </Button>
                    )}

                  <Link
                    href={`/orders/${order.id}`}
                    className="inline-flex min-h-touch-min items-center justify-center gap-xs rounded-button border border-outline bg-surface px-md py-sm text-label-lg text-on-surface hover:bg-surface-container"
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

      <OrderWeightSheet
        isOpen={Boolean(weightTarget)}
        item={weightTarget?.item ?? null}
        saving={weightSaving}
        error={weightError}
        canRetry={weightCanRetry}
        onClose={() => {
          if (!weightSaving) setWeightTarget(null);
        }}
        onSave={(orderItemId, finalQuantity) =>
          void handleSaveWeight(orderItemId, finalQuantity)
        }
      />
    </div>
  );
}
