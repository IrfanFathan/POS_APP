"use client";

import { AlertCircle, ArrowRight, Banknote, ChefHat, ChevronDown, Package, User, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { WaitTimeBadge } from "@/components/orders/OrderBadges";
import { OrderTokenCreatedSheet } from "@/components/orders/OrderTokenCreatedSheet";
import { Alert, Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
import { cn } from "@/lib/cn";
import type { RepeatOrderPayload } from "@/lib/customers/queries";
import {
  computeLineTotalPaise,
  formatGrams,
  formatPaise,
  formatRate,
} from "@/lib/format";
import type { OrderStripItem, StoreOrderSettings } from "@/lib/orders/queries";
import type {
  SellCategory,
  SellCustomer,
  SellProduct,
} from "@/lib/sales/queries";
import { CartSheet } from "./CartSheet";
import { CustomerPickerSheet } from "./CustomerPickerSheet";
import { WeightEntrySheet, type CartItemDraft } from "./WeightEntrySheet";

type Props = {
  initialCategories: SellCategory[];
  initialProducts: SellProduct[];
  initialCustomers: SellCustomer[];
  initialError: string | null;
  canDiscount: boolean;
  canCreateOrder?: boolean;
  initialOpenOrders?: OrderStripItem[];
  orderSettings?: Pick<StoreOrderSettings, "warnMinutes" | "urgentMinutes">;
  storeBranding?: {
    storeName: string;
    storeAddress?: string;
    storePhone?: string;
    billHeader?: string;
    billFooter?: string;
    staffName?: string;
  };
  initialRepeatOrder?: RepeatOrderPayload | null;
};

const LAST_QTY_STORAGE_KEY = "pos_last_qty_v1";
const MAX_STORED_QTY = 500_000;

function readStoredLastQuantities(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(LAST_QTY_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value > 0 &&
        value <= MAX_STORED_QTY
      ) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredLastQuantities(map: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LAST_QTY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage access errors in restricted modes
  }
}

export function SellClient({
  initialCategories,
  initialProducts,
  initialCustomers,
  initialError,
  canDiscount,
  canCreateOrder = false,
  initialOpenOrders = [],
  orderSettings = { warnMinutes: 10, urgentMinutes: 20 },
  storeBranding,
  initialRepeatOrder = null,
}: Props) {
  const router = useRouter();
  const customerBtnRef = useRef<HTMLButtonElement>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [addedCustomers, setAddedCustomers] = useState<SellCustomer[]>([]);
  const [selectedCustomer, setSelectedCustomer] =
    useState<SellCustomer | null>(() => {
      if (!initialRepeatOrder) return null;
      return (
        initialCustomers.find((c) => c.id === initialRepeatOrder.customerId) ??
        null
      );
    });

  const [cartItems, setCartItems] = useState<CartItemDraft[]>(() => {
    if (!initialRepeatOrder) return [];
    return initialRepeatOrder.items.map((item, idx) => ({
      id: `repeat-${initialRepeatOrder.saleId}-${item.productId}-${idx}`,
      productId: item.productId,
      productName: item.productName,
      unit: item.unit,
      unitPricePaise: item.currentPricePaise,
      quantity: item.quantity,
      variants: item.variants,
      availableVariants: item.availableVariants,
      imageUrl: item.imageUrl,
    }));
  });
  const [repeatNoticeDismissed, setRepeatNoticeDismissed] = useState(false);
  const [weightProduct, setWeightProduct] = useState<SellProduct | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<CartItemDraft | null>(
    null,
  );
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{
    id: string;
    tokenNumber: string;
    customerName: string;
    itemCount: number;
    totalPaise: number;
  } | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, string>>({});
  const [lastQuantityByProduct, setLastQuantityByProduct] = useState<Record<
    string,
    number
  > | null>(null);

  const customers = useMemo(() => {
    const existingIds = new Set(initialCustomers.map((c) => c.id));
    const extras = addedCustomers.filter((c) => !existingIds.has(c.id));
    return [...initialCustomers, ...extras];
  }, [initialCustomers, addedCustomers]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === "all") return initialProducts;
    return initialProducts.filter((p) => p.categoryId === selectedCategory);
  }, [initialProducts, selectedCategory]);

  const cartSummary = useMemo(() => {
    let totalPaise = 0;
    let totalGrams = 0;
    let totalPieces = 0;
    for (const item of cartItems) {
      totalPaise += computeLineTotalPaise(
        item.quantity,
        item.unitPricePaise,
        item.unit,
      );
      if (item.unit === "kg") totalGrams += item.quantity;
      else totalPieces += item.quantity;
    }
    const metaParts: string[] = [
      `${cartItems.length} ${cartItems.length === 1 ? "item" : "items"}`,
    ];
    if (totalGrams > 0) metaParts.push(formatGrams(totalGrams));
    if (totalPieces > 0) metaParts.push(`${totalPieces} qty`);
    return {
      totalPaise,
      meta: metaParts.join(" • "),
    };
  }, [cartItems]);

  function openWeightSheet(
    product: SellProduct,
    editingItem: CartItemDraft | null,
  ) {
    // Hydrate from sessionStorage lazily on first client tap to avoid SSR hydration mismatches
    if (lastQuantityByProduct === null) {
      setLastQuantityByProduct(readStoredLastQuantities());
    }
    setEditingCartItem(editingItem);
    setWeightProduct(product);
  }

  function handleConfirmWeightItem(nextItem: CartItemDraft) {
    setCartItems((prev) => {
      const idx = prev.findIndex((item) => item.id === nextItem.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = nextItem;
        return copy;
      }
      return [...prev, nextItem];
    });
    if (
      Number.isSafeInteger(nextItem.quantity) &&
      nextItem.quantity > 0 &&
      nextItem.quantity <= MAX_STORED_QTY
    ) {
      const base = lastQuantityByProduct ?? readStoredLastQuantities();
      const updated = { ...base, [nextItem.productId]: nextItem.quantity };
      setLastQuantityByProduct(updated);
      writeStoredLastQuantities(updated);
    }
    setWeightProduct(null);
    setEditingCartItem(null);
  }

  function handleEditCartItem(item: CartItemDraft) {
    const product =
      initialProducts.find((p) => p.id === item.productId) ??
      ({
        id: item.productId,
        categoryId: "",
        name: item.productName,
        unit: item.unit,
        pricePaise: item.unitPricePaise,
        variants: item.availableVariants,
        imageUrl: item.imageUrl,
      } satisfies SellProduct);
    setCartOpen(false);
    // Defer opening WeightEntrySheet by one frame so CartSheet focus cleanup finishes first
    requestAnimationFrame(() => {
      openWeightSheet(product, item);
    });
  }

  const repeatPriceChanges = useMemo(() => {
    if (!initialRepeatOrder) return [];
    const seen = new Set<string>();
    const deduped = [];
    for (const item of initialRepeatOrder.items) {
      if (!item.priceChanged) continue;
      const key = `${item.productId}|${item.oldPricePaise}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
    }
    return deduped;
  }, [initialRepeatOrder]);
  const repeatSkipped = initialRepeatOrder?.skippedItems ?? [];
  const repeatCustomerMissing = Boolean(
    initialRepeatOrder && !initialRepeatOrder.customerFound,
  );
  const repeatAllSkipped = Boolean(
    initialRepeatOrder && initialRepeatOrder.items.length === 0,
  );
  const showRepeatNotice =
    Boolean(initialRepeatOrder) &&
    !repeatNoticeDismissed &&
    (repeatPriceChanges.length > 0 ||
      repeatSkipped.length > 0 ||
      repeatCustomerMissing);

  if (initialError) {
    return (
      <ErrorRetry message={initialError} onRetry={() => router.refresh()} />
    );
  }

  return (
    <div className="-mt-xs flex flex-1 flex-col gap-sm pb-36 sm:mt-0 sm:gap-md">
      {/* Repeat order price-change / skipped-item notice */}
      {showRepeatNotice && (
        <Alert
          variant="info"
          title={
            repeatAllSkipped
              ? "Last order items could not be added"
              : "Last order loaded at current prices"
          }
          className="relative pr-16"
        >
          <div className="flex flex-col gap-xs">
            {repeatCustomerMissing && (
              <p>
                Original customer is no longer active. Sale set to Walk-in.
              </p>
            )}
            {repeatPriceChanges.map((item) => (
              <p
                key={`${item.productId}-${item.oldPricePaise}`}
                className="tabular-nums malayalam-text"
              >
                Price changed: {item.productName}{" "}
                {formatRate(item.oldPricePaise, item.unit)} →{" "}
                {formatRate(item.currentPricePaise, item.unit)}
              </p>
            ))}
            {repeatSkipped.map((item, idx) => (
              <p key={`${item.productName}-${idx}`} className="malayalam-text">
                Skipped {item.productName} (
                {item.reason === "unit_changed"
                  ? "unit changed"
                  : "no longer active"}
                ).
              </p>
            ))}
          </div>
          <button
            type="button"
            aria-label="Dismiss price change notice"
            onClick={() => {
              setRepeatNoticeDismissed(true);
              customerBtnRef.current?.focus();
            }}
            className="absolute right-2 top-2 inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button hover:bg-surface/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      )}

      {/* Airbnb-inspired Search & Action Pill Bar + Open Orders Strip */}
      <section
        aria-label="Open orders"
        className="flex flex-col gap-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-xs rounded-2xl border border-hairline-soft bg-surface p-1.5 shadow-card-float md:rounded-full">
          <button
            ref={customerBtnRef}
            type="button"
            onClick={() => setCustomerPickerOpen(true)}
            className="inline-flex min-h-touch-min min-w-[150px] flex-1 basis-[150px] items-center gap-sm rounded-full px-sm text-left text-label-md text-on-surface transition-colors hover:bg-surface-container"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
            >
              <User className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Customer
              </span>
              <span className="truncate text-label-lg font-semibold text-on-surface malayalam-text">
                {selectedCustomer ? selectedCustomer.name : "Walk-in"}
              </span>
            </span>
            {selectedCustomer && selectedCustomer.balancePaise > 0 && (
              <span className="inline-flex shrink-0 items-center gap-xs rounded-chip bg-danger-container px-xs py-0.5 text-label-sm text-on-danger-container tabular-nums">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{formatPaise(selectedCustomer.balancePaise)} due</span>
              </span>
            )}
            <ChevronDown
              className="h-4 w-4 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </button>

          <div className="flex w-full shrink-0 items-center gap-xs pr-0.5 min-[400px]:w-auto">
            <Link
              href="/orders/queue"
              className="inline-flex min-h-touch-min flex-1 items-center justify-center gap-xs rounded-full border border-outline-variant bg-surface-container-low px-md py-xs text-label-md text-on-surface transition-colors hover:bg-surface-container min-[400px]:flex-initial"
            >
              <ChefHat className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Queue ({initialOpenOrders.length})</span>
            </Link>
            <Link
              href="/orders/pending"
              className="inline-flex min-h-touch-min flex-1 items-center justify-center gap-xs rounded-full border border-outline-variant bg-surface-container-low px-md py-xs text-label-md text-on-surface transition-colors hover:bg-surface-container min-[400px]:flex-initial"
            >
              <Banknote className="h-4 w-4 text-success" aria-hidden="true" />
              <span>
                Pay ({initialOpenOrders.filter((o) => o.status === "ready").length})
              </span>
            </Link>
          </div>
        </div>

        {initialOpenOrders.length > 0 && (
          <div className="flex flex-nowrap items-center gap-xs overflow-x-auto rounded-card border border-hairline-soft bg-surface-container-low px-sm py-xs">
            {initialOpenOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/orders/${ord.id}`}
                className="inline-flex min-h-touch-min shrink-0 items-center gap-xs rounded-chip border border-outline-variant bg-surface px-sm py-xs text-label-md shadow-sm transition-shadow hover:border-primary hover:shadow-card-float"
              >
                <span className="font-bold text-primary tabular-nums">
                  {ord.tokenNumber}
                </span>
                {ord.status === "ready" ? (
                  <span className="rounded-chip bg-success-container px-xs py-0.5 text-label-sm text-on-success-container">
                    Ready
                  </span>
                ) : (
                  <WaitTimeBadge
                    createdAtIso={ord.createdAt}
                    warnMinutes={orderSettings.warnMinutes}
                    urgentMinutes={orderSettings.urgentMinutes}
                  />
                )}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Category strip */}
      <div className="flex flex-col gap-xs border-b border-hairline-soft pb-sm">
        <div
          role="group"
          aria-label="Product categories"
          className="-mx-lg flex flex-nowrap items-center gap-xs overflow-x-auto px-lg py-0.5 min-[400px]:mx-0 min-[400px]:flex-wrap min-[400px]:gap-sm min-[400px]:overflow-visible min-[400px]:px-0 min-[400px]:py-0"
        >
          <Chip
            selected={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
            className="shrink-0 whitespace-nowrap"
          >
            All
          </Chip>
          {initialCategories.map((cat) => (
            <Chip
              key={cat.id}
              selected={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className="shrink-0 whitespace-nowrap"
            >
              {cat.name}
            </Chip>
          ))}
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {filteredProducts.length}{" "}
        {filteredProducts.length === 1 ? "product" : "products"} shown
      </p>

      {/* Responsive Photo-First Product Grid (Airbnb property-card style) */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title="No active products"
          description="Add active products in the Products tab to start selling."
        />
      ) : (
        <div className="grid grid-cols-1 gap-md min-[320px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {filteredProducts.map((product) => {
            const hasValidImg = Boolean(
              product.imageUrl && failedUrls[product.id] !== product.imageUrl,
            );
            const imgSrc = hasValidImg
              ? product.imageUrl!
              : PRODUCT_IMAGE_PLACEHOLDER;
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => openWeightSheet(product, null)}
                className="group flex h-full min-w-0 flex-col overflow-hidden rounded-card border border-hairline-soft bg-surface text-left transition-[border-color,box-shadow,transform] duration-state-change hover:-translate-y-0.5 hover:border-outline hover:shadow-card-float active:scale-[0.98]"
              >
                <div className="relative h-32 w-full shrink-0 overflow-hidden bg-surface-container sm:h-36">
                  <img
                    src={imgSrc}
                    alt=""
                    width={240}
                    height={144}
                    loading="lazy"
                    onError={() => {
                      if (product.imageUrl) {
                        setFailedUrls((prev) => ({
                          ...prev,
                          [product.id]: product.imageUrl!,
                        }));
                      }
                    }}
                    className={cn(
                      "h-full w-full transition-transform duration-200 group-hover:scale-[1.02]",
                      hasValidImg ? "object-cover" : "object-contain p-sm",
                    )}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute left-2.5 top-2.5 rounded-full bg-surface/95 px-2.5 py-0.5 text-[11px] font-semibold text-on-surface shadow-card-float"
                  >
                    per {product.unit}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between gap-xs p-md">
                  <span className="text-title-md text-on-surface malayalam-text">
                    {product.name}
                  </span>
                  <span className="text-label-lg font-semibold text-primary-active tabular-nums">
                    {formatRate(product.pricePaise, product.unit)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Sticky CartBar sitting cleanly above BottomNav (safe-area & 200%-zoom aware) */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-[var(--bottom-nav-height,calc(4rem+env(safe-area-inset-bottom)))] left-0 right-0 z-20 mx-auto w-full max-w-md border-t border-outline-variant bg-surface px-lg py-sm shadow-upward md:max-w-3xl lg:max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <div
              aria-live="polite"
              aria-atomic="true"
              className="flex min-w-0 flex-col"
            >
              <span className="text-label-md text-on-surface-variant tabular-nums">
                {cartSummary.meta}
              </span>
              <span
                data-testid="cartbar-total"
                className="text-headline-md text-on-surface tabular-nums"
              >
                {formatPaise(cartSummary.totalPaise)}
              </span>
            </div>

            <Button
              type="button"
              variant="commit"
              size="lg"
              rightIcon={<ArrowRight className="h-5 w-5" aria-hidden="true" />}
              onClick={() => setCartOpen(true)}
            >
              Checkout
            </Button>
          </div>
        </div>
      )}

      <WeightEntrySheet
        isOpen={Boolean(weightProduct)}
        product={weightProduct}
        editingItem={editingCartItem}
        lastQuantity={
          weightProduct && lastQuantityByProduct
            ? (lastQuantityByProduct[weightProduct.id] ?? null)
            : null
        }
        onClose={() => {
          setWeightProduct(null);
          setEditingCartItem(null);
        }}
        onConfirm={handleConfirmWeightItem}
      />

      <CustomerPickerSheet
        isOpen={customerPickerOpen}
        customers={customers}
        selectedCustomerId={selectedCustomer?.id ?? null}
        onClose={() => setCustomerPickerOpen(false)}
        onSelect={setSelectedCustomer}
        onCustomerCreated={(customer) =>
          setAddedCustomers((prev) => [...prev, customer])
        }
      />

      <CartSheet
        isOpen={cartOpen}
        items={cartItems}
        selectedCustomer={selectedCustomer}
        canDiscount={canDiscount}
        canCreateOrder={canCreateOrder}
        storeBranding={storeBranding}
        onClose={() => setCartOpen(false)}
        onOpenCustomerPicker={() => setCustomerPickerOpen(true)}
        onEditItem={handleEditCartItem}
        onRemoveItem={(itemId) =>
          setCartItems((prev) => prev.filter((item) => item.id !== itemId))
        }
        onSaleCompleted={() => {
          setCartItems([]);
          setSelectedCustomer(null);
          setCartOpen(false);
        }}
        onOrderCreated={(order) => {
          setCartItems([]);
          setSelectedCustomer(null);
          setCartOpen(false);
          setCreatedOrder(order);
        }}
      />

      <OrderTokenCreatedSheet
        isOpen={Boolean(createdOrder)}
        order={createdOrder}
        onClose={() => setCreatedOrder(null)}
      />
    </div>
  );
}
