"use client";

import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Check,
  ChefHat,
  ChevronDown,
  Package,
  Search,
  SearchX,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { WaitTimeBadge } from "@/components/orders/OrderBadges";
import { OrderTokenCreatedSheet } from "@/components/orders/OrderTokenCreatedSheet";
import { Alert, Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
import { cn } from "@/lib/cn";
import type { RepeatOrderPayload } from "@/lib/customers/queries";
import {
  formatGrams,
  formatPaise,
  formatRate,
  MIN_AMOUNT_ENTRY_PAISE,
} from "@/lib/format";
import type { OrderStripItem, StoreOrderSettings } from "@/lib/orders/queries";
import type {
  SellCategory,
  SellCustomer,
  SellProduct,
} from "@/lib/sales/queries";
import { CartSheet } from "./CartSheet";
import { CustomerPickerSheet } from "./CustomerPickerSheet";
import {
  getCartItemLineTotalPaise,
  type CartItemDraft,
  type LastProductEntry,
  WeightEntrySheet,
} from "./WeightEntrySheet";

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

type ProductCartSummary = {
  lineCount: number;
  totalQuantity: number;
  totalPaise: number;
  unit: SellProduct["unit"];
  qtyLabel: string;
};

const LAST_QTY_STORAGE_KEY = "pos_last_qty_v1";
const LAST_ENTRY_STORAGE_KEY = "pos_last_entry_v1";
const MAX_STORED_QTY = 500_000;

function readStoredLastEntries(): Record<string, LastProductEntry> {
  if (typeof window === "undefined") return {};
  const result: Record<string, LastProductEntry> = {};
  try {
    const legacyRaw = window.sessionStorage.getItem(LAST_QTY_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed: unknown = JSON.parse(legacyRaw);
      if (legacyParsed && typeof legacyParsed === "object" && !Array.isArray(legacyParsed)) {
        for (const [key, value] of Object.entries(legacyParsed)) {
          if (
            typeof value === "number" &&
            Number.isSafeInteger(value) &&
            value > 0 &&
            value <= MAX_STORED_QTY
          ) {
            result[key] = { entryMode: "weight", quantity: value };
          }
        }
      }
    }

    const raw = window.sessionStorage.getItem(LAST_ENTRY_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (!value || typeof value !== "object") continue;
          const v = value as Record<string, unknown>;
          if (
            v.entryMode === "amount" &&
            typeof v.amountPaise === "number" &&
            Number.isSafeInteger(v.amountPaise) &&
            v.amountPaise >= MIN_AMOUNT_ENTRY_PAISE &&
            typeof v.quantity === "number" &&
            Number.isSafeInteger(v.quantity) &&
            v.quantity > 0 &&
            v.quantity <= MAX_STORED_QTY
          ) {
            result[key] = {
              entryMode: "amount",
              amountPaise: v.amountPaise,
              quantity: v.quantity,
            };
          } else if (
            v.entryMode === "weight" &&
            typeof v.quantity === "number" &&
            Number.isSafeInteger(v.quantity) &&
            v.quantity > 0 &&
            v.quantity <= MAX_STORED_QTY
          ) {
            result[key] = { entryMode: "weight", quantity: v.quantity };
          }
        }
      }
    }
  } catch {
    return result;
  }
  return result;
}

function writeStoredLastEntries(map: Record<string, LastProductEntry>) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LAST_ENTRY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage access errors in restricted modes
  }
}

function formatCartQtyLabel(
  quantity: number,
  unit: SellProduct["unit"],
): string {
  if (unit === "kg") return formatGrams(quantity);
  return `${quantity} ${unit}`;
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
  const searchId = useId();
  const customerBtnRef = useRef<HTMLButtonElement>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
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
      entryMode: item.entryMode,
      ...(item.entryMode === "amount" && item.amountPaise !== undefined
        ? { amountPaise: item.amountPaise }
        : {}),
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
  const [justAddedProductId, setJustAddedProductId] = useState<string | null>(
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
  const [lastEntryByProduct, setLastEntryByProduct] = useState<Record<
    string,
    LastProductEntry
  > | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const customers = useMemo(() => {
    const existingIds = new Set(initialCustomers.map((c) => c.id));
    const extras = addedCustomers.filter((c) => !existingIds.has(c.id));
    return [...initialCustomers, ...extras];
  }, [initialCustomers, addedCustomers]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    return initialProducts.filter((product) => {
      if (
        selectedCategory !== "all" &&
        product.categoryId !== selectedCategory
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      return product.name.toLowerCase().includes(normalizedQuery);
    });
  }, [initialProducts, selectedCategory, normalizedQuery]);

  const cartByProduct = useMemo(() => {
    const map: Record<string, ProductCartSummary> = {};
    for (const item of cartItems) {
      const lineTotal = getCartItemLineTotalPaise(item);
      const prev = map[item.productId];
      if (!prev) {
        map[item.productId] = {
          lineCount: 1,
          totalQuantity: item.quantity,
          totalPaise: lineTotal,
          unit: item.unit,
          qtyLabel: formatCartQtyLabel(item.quantity, item.unit),
        };
      } else {
        const nextQty = prev.totalQuantity + item.quantity;
        prev.lineCount += 1;
        prev.totalQuantity = nextQty;
        prev.totalPaise += lineTotal;
        prev.qtyLabel = formatCartQtyLabel(nextQty, prev.unit);
      }
    }
    return map;
  }, [cartItems]);

  const cartSummary = useMemo(() => {
    let totalPaise = 0;
    let totalGrams = 0;
    let totalPieces = 0;
    for (const item of cartItems) {
      totalPaise += getCartItemLineTotalPaise(item);
      if (item.unit === "kg") totalGrams += item.quantity;
      else totalPieces += item.quantity;
    }
    if (cartItems.length === 0) {
      return {
        totalPaise: 0,
        meta: "0 items • Tap product to add",
      };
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

  const queueCount = initialOpenOrders.length;
  const readyCount = useMemo(
    () => initialOpenOrders.filter((o) => o.status === "ready").length,
    [initialOpenOrders],
  );
  const preparingCount = queueCount - readyCount;

  function triggerAddedFeedback(productId: string) {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setJustAddedProductId(productId);
    feedbackTimerRef.current = setTimeout(() => {
      setJustAddedProductId((cur) => (cur === productId ? null : cur));
    }, 900);
  }

  function openWeightSheet(
    product: SellProduct,
    editingItem: CartItemDraft | null,
  ) {
    // Hydrate from sessionStorage lazily on first client tap to avoid SSR hydration mismatches
    if (lastEntryByProduct === null) {
      setLastEntryByProduct(readStoredLastEntries());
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
      const base = lastEntryByProduct ?? readStoredLastEntries();
      const updated: Record<string, LastProductEntry> = {
        ...base,
        [nextItem.productId]: {
          entryMode: nextItem.entryMode ?? "weight",
          quantity: nextItem.quantity,
          ...(nextItem.entryMode === "amount" &&
          nextItem.amountPaise !== undefined
            ? { amountPaise: nextItem.amountPaise }
            : {}),
        },
      };
      setLastEntryByProduct(updated);
      writeStoredLastEntries(updated);
    }
    triggerAddedFeedback(nextItem.productId);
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
        quickWeightsG: [],
        quickAmountsPaise: [],
        quickCounts: [],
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

  const customerSelected = Boolean(selectedCustomer);
  const hasDue = Boolean(selectedCustomer && selectedCustomer.balancePaise > 0);
  const hasAdvance = Boolean(
    selectedCustomer && selectedCustomer.balancePaise < 0,
  );

  return (
    <div className="-mt-xs flex flex-1 flex-col gap-sm pb-40 sm:mt-0 sm:gap-md">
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

      {/* Counter POS Dock: Customer selector + Queue & Pay status pills + Open orders strip */}
      <section
        aria-label="Open orders"
        className="flex flex-col gap-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-xs rounded-2xl border border-hairline-soft bg-surface p-1.5 shadow-card-float md:rounded-full">
          <button
            ref={customerBtnRef}
            type="button"
            onClick={() => setCustomerPickerOpen(true)}
            className={cn(
              "inline-flex min-h-touch-min w-full min-w-0 items-center gap-sm overflow-hidden rounded-full px-sm text-left transition-colors duration-state-change hover:bg-surface-container sm:flex-1",
              customerSelected && "bg-primary-container",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                customerSelected
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container-high text-on-surface-variant",
              )}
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
            {hasDue && selectedCustomer && (
              <span className="inline-flex shrink-0 items-center gap-xs rounded-chip bg-danger-container px-xs py-0.5 text-label-sm font-semibold text-on-danger-container tabular-nums">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{formatPaise(selectedCustomer.balancePaise)} due</span>
              </span>
            )}
            {hasAdvance && selectedCustomer && (
              <span className="inline-flex shrink-0 items-center rounded-chip bg-success-container px-xs py-0.5 text-label-sm font-semibold text-on-success-container tabular-nums">
                <span>{formatPaise(Math.abs(selectedCustomer.balancePaise))} adv</span>
              </span>
            )}
            <ChevronDown
              className="h-4 w-4 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </button>

          <div className="flex w-full shrink-0 items-center gap-xs pr-0.5 sm:w-auto">
            <Link
              href="/orders/queue"
              title={
                queueCount > 0
                  ? `${preparingCount} in butcher queue`
                  : "No active butcher queue orders"
              }
              className={cn(
                "inline-flex min-h-touch-min flex-1 items-center justify-center gap-xs rounded-full border px-md py-xs text-label-md transition-colors duration-state-change sm:flex-initial",
                queueCount > 0
                  ? "border-primary bg-primary-container font-semibold text-on-primary-container"
                  : "border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container",
              )}
            >
              <ChefHat
                className={cn(
                  "h-4 w-4 shrink-0",
                  queueCount > 0 ? "text-primary-active" : "text-primary",
                )}
                aria-hidden="true"
              />
              <span className="tabular-nums">Queue ({queueCount})</span>
            </Link>
            <Link
              href="/orders/pending"
              title={
                readyCount > 0
                  ? `${readyCount} ready for payment`
                  : "No orders ready for payment"
              }
              className={cn(
                "inline-flex min-h-touch-min flex-1 items-center justify-center gap-xs rounded-full border px-md py-xs text-label-md transition-colors duration-state-change sm:flex-initial",
                readyCount > 0
                  ? "border-success bg-success-container font-semibold text-on-success-container"
                  : "border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container",
              )}
            >
              <Banknote
                className="h-4 w-4 shrink-0 text-success"
                aria-hidden="true"
              />
              <span className="tabular-nums">Pay ({readyCount})</span>
            </Link>
          </div>
        </div>

        {initialOpenOrders.length > 0 && (
          <div className="flex flex-nowrap items-center gap-xs overflow-x-auto rounded-card border border-hairline-soft bg-surface-container-low px-sm py-xs">
            {initialOpenOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/orders/${ord.id}`}
                className="inline-flex min-h-touch-min shrink-0 items-center gap-xs rounded-chip border border-outline-variant bg-surface px-sm py-xs text-label-md shadow-sm transition-shadow duration-state-change hover:border-primary hover:shadow-card-float"
              >
                <span className="font-bold text-primary tabular-nums">
                  {ord.tokenNumber}
                </span>
                {ord.status === "ready" ? (
                  <span className="rounded-chip bg-success-container px-xs py-0.5 text-label-sm font-semibold text-on-success-container">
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

      {/* Product Search + Category Strip */}
      <div className="flex flex-col gap-xs border-b border-hairline-soft pb-sm">
        {initialProducts.length > 0 && (
          <div className="relative flex items-center">
            <label htmlFor={searchId} className="sr-only">
              Search products
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-on-surface-variant"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              inputMode="search"
              placeholder="Search chicken, cuts, eggs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-touch-min w-full rounded-full border border-hairline-soft bg-surface-container-low py-sm pl-10 pr-11 text-body-md text-on-surface malayalam-text placeholder:text-on-surface-variant transition-[border-color,background-color,box-shadow] duration-state-change focus:border-on-surface focus:bg-surface focus:shadow-card-float"
            />
            {searchQuery !== "" && (
              <button
                type="button"
                aria-label="Clear product search"
                onClick={() => setSearchQuery("")}
                className="absolute right-1 inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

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

      {/* Adaptive POS Product Grid */}
      {initialProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title="No active products"
          description="Add active products in the Products tab to start selling."
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={<SearchX className="h-6 w-6" aria-hidden="true" />}
          title="No matching products"
          description={
            selectedCategory !== "all" && normalizedQuery
              ? "Try clearing search or viewing all categories."
              : "No products match your current filter."
          }
          action={
            <Button
              type="button"
              variant="outlined"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("all");
              }}
            >
              Show all products
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-sm min-[400px]:gap-md sm:grid-cols-3 lg:grid-cols-4">
          {filteredProducts.map((product) => {
            const hasValidImg = Boolean(
              product.imageUrl && failedUrls[product.id] !== product.imageUrl,
            );
            const imgSrc = hasValidImg
              ? product.imageUrl!
              : PRODUCT_IMAGE_PLACEHOLDER;
            const inCart = cartByProduct[product.id];
            const isJustAdded = justAddedProductId === product.id;

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => openWeightSheet(product, null)}
                className={cn(
                  "group relative flex h-full min-w-0 flex-col overflow-hidden rounded-card text-left transition-[border-color,background-color,box-shadow] duration-state-change active:scale-[0.98]",
                  inCart
                    ? "border-2 border-primary bg-primary-container shadow-card-float"
                    : "border border-hairline-soft bg-surface hover:border-outline hover:shadow-card-float",
                )}
              >
                <div className="relative h-28 w-full shrink-0 overflow-hidden bg-surface-container sm:h-32 md:h-36">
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
                      "h-full w-full transition-transform duration-150 group-hover:scale-[1.02]",
                      hasValidImg ? "object-cover" : "object-contain p-sm",
                    )}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-2 rounded-full border border-black/10 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-on-surface shadow-sm"
                  >
                    per {product.unit}
                  </span>

                  {(inCart || isJustAdded) && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-sm tabular-nums",
                        isJustAdded
                          ? "bg-success text-on-success"
                          : "bg-primary text-on-primary",
                      )}
                    >
                      {isJustAdded && (
                        <Check className="h-3 w-3 shrink-0" />
                      )}
                      <span>
                        {inCart
                          ? `${inCart.qtyLabel}${inCart.lineCount > 1 ? ` ×${inCart.lineCount}` : ""}`
                          : "Added"}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-xs p-sm min-[400px]:p-md">
                  <span className="line-clamp-2 text-title-md text-on-surface malayalam-text">
                    {product.name}
                  </span>

                  <div className="flex flex-wrap items-baseline justify-between gap-xs pt-0.5 tabular-nums">
                    <span className="text-label-lg font-semibold text-primary-active">
                      {formatRate(product.pricePaise, product.unit)}
                    </span>
                    {inCart && (
                      <span
                        aria-hidden="true"
                        className="text-label-sm font-bold text-primary"
                      >
                        {formatPaise(inCart.totalPaise)}
                      </span>
                    )}
                  </div>

                  {inCart && (
                    <span className="sr-only">
                      In cart: {inCart.qtyLabel}, {formatPaise(inCart.totalPaise)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Persistent Cart Summary Bar cleanly docked above BottomNav */}
      <div
        role="region"
        aria-label="Cart summary"
        className={cn(
          "fixed bottom-[var(--bottom-nav-height,calc(4rem+env(safe-area-inset-bottom)))] left-0 right-0 z-20 mx-auto w-full max-w-md border-t bg-surface px-lg shadow-upward md:max-w-3xl lg:max-w-5xl",
          cartItems.length > 0
            ? "border-primary py-sm"
            : "border-hairline-soft py-xs",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <div
            aria-live="polite"
            aria-atomic="true"
            className="flex min-w-0 flex-1 items-center gap-sm"
          >
            <span
              aria-hidden="true"
              className={cn(
                "hidden h-9 w-9 shrink-0 items-center justify-center rounded-full min-[360px]:inline-flex",
                cartItems.length > 0
                  ? "bg-success-container text-success"
                  : "bg-surface-container text-on-surface-variant",
              )}
            >
              <ShoppingBag className="h-4 w-4" />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-label-md text-on-surface-variant tabular-nums">
                {cartSummary.meta}
              </span>
              <span
                data-testid="cartbar-total"
                className={cn(
                  "tabular-nums",
                  cartItems.length > 0
                    ? "text-headline-md text-on-surface"
                    : "text-title-md text-on-surface-variant",
                )}
              >
                {formatPaise(cartSummary.totalPaise)}
              </span>
            </div>
          </div>

          {cartItems.length > 0 ? (
            <Button
              type="button"
              variant="commit"
              size="lg"
              rightIcon={<ArrowRight className="h-5 w-5" aria-hidden="true" />}
              onClick={() => setCartOpen(true)}
            >
              Checkout
            </Button>
          ) : (
            <Button
              type="button"
              variant="outlined"
              onClick={() => setCartOpen(true)}
            >
              Cart
            </Button>
          )}
        </div>
      </div>

      <WeightEntrySheet
        isOpen={Boolean(weightProduct)}
        product={weightProduct}
        editingItem={editingCartItem}
        lastEntry={
          weightProduct && lastEntryByProduct
            ? (lastEntryByProduct[weightProduct.id] ?? null)
            : null
        }
        existingInCartLabel={
          weightProduct ? (cartByProduct[weightProduct.id]?.qtyLabel ?? null) : null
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
