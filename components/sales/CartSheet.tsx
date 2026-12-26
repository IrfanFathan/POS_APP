"use client";

import {
  AlertCircle,
  Banknote,
  Check,
  ChefHat,
  ChevronDown,
  FileText,
  Pencil,
  QrCode,
  ReceiptText,
  Split,
  Trash2,
  User,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { InvoicePreviewSheet } from "@/components/invoice/InvoicePreviewSheet";
import {
  Alert,
  BottomSheet,
  Button,
  EmptyState,
  ErrorRetry,
  SegmentedControl,
  TextField,
} from "@/components/ui";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
import { parseRupeesToPaise } from "@/lib/catalog/validation";
import { cn } from "@/lib/cn";
import {
  formatGrams,
  formatPaise,
  formatRate,
} from "@/lib/format";
import {
  buildInvoicePreviewData,
  formatDerivedWeightLabel,
} from "@/lib/invoice/template";
import type { SellCustomer } from "@/lib/sales/queries";
import {
  computeDiscountPaise,
  type DiscountMode,
  type PaymentMode,
} from "@/lib/sales/validation";
import {
  getCartItemLineTotalPaise,
  type CartItemDraft,
} from "./WeightEntrySheet";

type Props = {
  isOpen: boolean;
  items: CartItemDraft[];
  selectedCustomer: SellCustomer | null;
  canDiscount: boolean;
  canCreateOrder?: boolean;
  storeBranding?: {
    storeName: string;
    storeAddress?: string;
    storePhone?: string;
    billHeader?: string;
    billFooter?: string;
    staffName?: string;
  };
  onClose: () => void;
  onOpenCustomerPicker: () => void;
  onEditItem: (item: CartItemDraft) => void;
  onRemoveItem: (itemId: string) => void;
  onSaleCompleted: (saleId: string) => void;
  onOrderCreated?: (order: {
    id: string;
    tokenNumber: string;
    customerName: string;
    itemCount: number;
    totalPaise: number;
  }) => void;
};

type CreateSaleApiResponse = {
  sale?: {
    id: string;
  };
  error?: string;
};

type CreateOrderApiResponse = {
  order?: {
    id: string;
    tokenNumber: string;
    totalPaise: number;
  };
  error?: string;
};

const PAYMENT_MODES: ReadonlyArray<{
  key: PaymentMode;
  label: string;
  icon: typeof Banknote;
}> = [
  { key: "cash", label: "Cash", icon: Banknote },
  { key: "upi", label: "UPI", icon: QrCode },
  { key: "credit", label: "Credit", icon: ReceiptText },
  { key: "split", label: "Split", icon: Split },
];

export function CartSheet({
  isOpen,
  items,
  selectedCustomer,
  canDiscount,
  canCreateOrder = false,
  storeBranding,
  onClose,
  onOpenCustomerPicker,
  onEditItem,
  onRemoveItem,
  onSaleCompleted,
  onOrderCreated,
}: Props) {
  const router = useRouter();
  const discountInputId = useId();
  const discountErrorId = useId();
  const savingRef = useRef(false);
  const backToProductsRef = useRef<HTMLButtonElement>(null);
  const prevItemCountRef = useRef(items.length);
  const idempotencyKeyRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (isOpen && prevItemCountRef.current > 0 && items.length === 0) {
      backToProductsRef.current?.focus();
    }
    prevItemCountRef.current = items.length;
  }, [isOpen, items.length]);

  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [discountInput, setDiscountInput] = useState("");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("inr");
  const [paidInput, setPaidInput] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, string>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const orderIdempotencyKeyRef = useRef<{ sig: string; key: string } | null>(
    null,
  );

  const subtotalPaise = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + getCartItemLineTotalPaise(item),
        0,
      ),
    [items],
  );

  const discountInvalid =
    canDiscount &&
    discountInput.trim() !== "" &&
    !/^\d+(?:\.\d{1,2})?$/.test(discountInput.trim());

  const discountPaise =
    canDiscount && !discountInvalid
      ? computeDiscountPaise(subtotalPaise, discountInput, discountMode)
      : 0;
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);

  const parsedSplitPaid =
    paymentMode === "split" ? parseRupeesToPaise(paidInput) : null;
  const splitPaidInvalid =
    paymentMode === "split" &&
    paidInput.trim() !== "" &&
    (parsedSplitPaid === null || parsedSplitPaid > totalPaise);

  const paidPaise =
    paymentMode === "cash" || paymentMode === "upi"
      ? totalPaise
      : paymentMode === "credit"
        ? 0
        : parsedSplitPaid ?? 0;

  const duePaise = Math.max(0, totalPaise - paidPaise);
  const creditNeedsCustomer =
    (paymentMode === "credit" || (paymentMode === "split" && duePaise > 0)) &&
    !selectedCustomer;
  const creditZeroTotal = paymentMode === "credit" && totalPaise <= 0;

  const submitDisabled =
    items.length === 0 ||
    creditNeedsCustomer ||
    creditZeroTotal ||
    discountInvalid ||
    splitPaidInvalid;

  const disabledHint = creditNeedsCustomer
    ? "Choose a customer for credit"
    : creditZeroTotal
      ? "Credit sale total must be greater than zero"
      : discountInvalid
        ? "Enter a valid discount"
        : splitPaidInvalid
          ? "Paid amount cannot exceed total"
          : items.length === 0
            ? "Add items to cart first"
            : undefined;

  function getOrCreateIdempotencyKey(): string {
    const payloadSig = JSON.stringify([
      selectedCustomer?.id ?? null,
      paymentMode,
      discountPaise,
      paymentMode === "split" ? paidPaise : 0,
      items.map((item) => [
        item.productId,
        item.entryMode ?? "weight",
        item.amountPaise ?? null,
        item.quantity,
        item.variants,
      ]),
    ]);
    if (idempotencyKeyRef.current?.sig === payloadSig) {
      return idempotencyKeyRef.current.key;
    }
    const nextKey = crypto.randomUUID();
    idempotencyKeyRef.current = { sig: payloadSig, key: nextKey };
    return nextKey;
  }

  const isBusy = saving || savingOrder;

  const previewInvoice = useMemo(
    () =>
      buildInvoicePreviewData({
        storeName: storeBranding?.storeName ?? "Chicken Shop POS",
        storeAddress: storeBranding?.storeAddress,
        storePhone: storeBranding?.storePhone,
        billHeader: storeBranding?.billHeader,
        billFooter: storeBranding?.billFooter,
        staffName: storeBranding?.staffName ?? "Counter",
        customerName: selectedCustomer?.name ?? "Walk-in",
        customerPhone: selectedCustomer?.phone ?? null,
        customerBalancePaise: selectedCustomer?.balancePaise ?? null,
        paymentMode,
        discountPaise,
        paidPaise,
        items: items.map((item) => ({
          id: item.id,
          productName: item.productName,
          unit: item.unit,
          unitPricePaise: item.unitPricePaise,
          entryMode: item.entryMode,
          quantity: item.quantity,
          lineTotalPaise: getCartItemLineTotalPaise(item),
          variants: item.variants,
        })),
      }),
    [
      storeBranding,
      selectedCustomer,
      paymentMode,
      discountPaise,
      paidPaise,
      items,
    ],
  );

  function getOrCreateOrderIdempotencyKey(): string {
    const payloadSig = JSON.stringify([
      selectedCustomer?.id ?? null,
      orderNotes.trim(),
      discountPaise,
      items.map((item) => [
        item.productId,
        item.entryMode ?? "weight",
        item.amountPaise ?? null,
        item.quantity,
        item.variants,
      ]),
    ]);
    if (orderIdempotencyKeyRef.current?.sig === payloadSig) {
      return orderIdempotencyKeyRef.current.key;
    }
    const nextKey = crypto.randomUUID();
    orderIdempotencyKeyRef.current = { sig: payloadSig, key: nextKey };
    return nextKey;
  }

  async function handleSaveAsOrder() {
    if (
      savingRef.current ||
      !canCreateOrder ||
      !onOrderCreated ||
      items.length === 0 ||
      discountInvalid
    ) {
      return;
    }

    savingRef.current = true;
    setSavingOrder(true);
    setSaveError(null);
    setCanRetry(false);

    const idempotencyKey = getOrCreateOrderIdempotencyKey();

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomer?.id ?? null,
          notes: orderNotes.trim(),
          discountPaise,
          idempotencyKey,
          items: items.map((item) => ({
            productId: item.productId,
            entryMode: item.entryMode ?? "weight",
            ...(item.entryMode === "amount" && item.amountPaise !== undefined
              ? { amountPaise: item.amountPaise }
              : {}),
            quantity: item.quantity,
            options:
              item.variants.length > 0 ? { variants: item.variants } : {},
          })),
        }),
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as CreateOrderApiResponse;

      if (!response.ok || !body.order?.id) {
        setSaveError(
          body.error ??
            "Could not create open order. Check your internet and try again.",
        );
        setCanRetry(
          response.ok ||
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
        );
        return;
      }

      orderIdempotencyKeyRef.current = null;
      const itemCount = items.length;
      const customerName = selectedCustomer?.name ?? "Walk-in";
      setDiscountInput("");
      setPaidInput("");
      setOrderNotes("");
      setPaymentMode("cash");
      onOrderCreated({
        id: body.order.id,
        tokenNumber: body.order.tokenNumber,
        customerName,
        itemCount,
        totalPaise: body.order.totalPaise,
      });
      router.refresh();
    } catch {
      setSaveError(
        "Could not create open order. Check your internet and try again.",
      );
      setCanRetry(true);
    } finally {
      savingRef.current = false;
      setSavingOrder(false);
    }
  }

  async function handleCompleteSale() {
    if (savingRef.current || submitDisabled) return;

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setCanRetry(false);

    const idempotencyKey = getOrCreateIdempotencyKey();

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomer?.id ?? null,
          paymentMode,
          discountPaise,
          paidPaise: paymentMode === "split" ? paidPaise : 0,
          idempotencyKey,
          items: items.map((item) => ({
            productId: item.productId,
            entryMode: item.entryMode ?? "weight",
            ...(item.entryMode === "amount" && item.amountPaise !== undefined
              ? { amountPaise: item.amountPaise }
              : {}),
            quantity: item.quantity,
            options:
              item.variants.length > 0 ? { variants: item.variants } : {},
          })),
        }),
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as CreateSaleApiResponse;

      if (!response.ok || !body.sale?.id) {
        setSaveError(
          body.error ??
            "Could not save sale. Check your internet and try again.",
        );
        setCanRetry(
          response.ok ||
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
        );
        return;
      }

      idempotencyKeyRef.current = null;
      setDiscountInput("");
      setPaidInput("");
      setOrderNotes("");
      setPaymentMode("cash");
      onSaleCompleted(body.sale.id);
      router.push(`/sell/thank-you/${body.sale.id}`);
    } catch {
      setSaveError("Could not save sale. Check your internet and try again.");
      setCanRetry(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
    <BottomSheet
      isOpen={isOpen && !previewOpen}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      disableClose={isBusy}
      title="Cart & payment"
      closeOnBackdropClick={!isBusy}
      footer={
        items.length > 0 ? (
          <div className="flex flex-col gap-xs">
            <Button
              type="button"
              variant="commit"
              size="lg"
              fullWidth
              disabled={submitDisabled || savingOrder}
              disabledHint={disabledHint}
              isLoading={saving}
              loadingText="Saving sale..."
              leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
              onClick={() => void handleCompleteSale()}
            >
              Complete sale • {formatPaise(totalPaise)}
            </Button>
            <div className="flex flex-col gap-xs min-[420px]:flex-row">
              {canCreateOrder && onOrderCreated && (
                <Button
                  type="button"
                  variant="outlined-primary"
                  fullWidth
                  disabled={saving || discountInvalid}
                  isLoading={savingOrder}
                  loadingText="Creating order..."
                  leftIcon={<ChefHat className="h-5 w-5" aria-hidden="true" />}
                  onClick={() => void handleSaveAsOrder()}
                >
                  Save as open order (Pay later)
                </Button>
              )}
              <Button
                type="button"
                variant="outlined"
                fullWidth={!canCreateOrder || !onOrderCreated}
                disabled={isBusy}
                leftIcon={<FileText className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setPreviewOpen(true)}
                className="shrink-0"
              >
                Preview bill
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <EmptyState
          title="No items yet"
          description="Add chicken or eggs from the product grid to start a sale."
          action={
            <Button
              ref={backToProductsRef}
              type="button"
              variant="primary"
              onClick={onClose}
            >
              Back to products
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-md">
          {saveError &&
            (canRetry ? (
              <ErrorRetry
                message={saveError}
                isRetrying={saving}
                onRetry={() => void handleCompleteSale()}
              />
            ) : (
              <Alert variant="danger">{saveError}</Alert>
            ))}

          {/* Customer selector row inside cart */}
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setSaveError(null);
              onOpenCustomerPicker();
            }}
            className="flex min-h-touch-min w-full items-center justify-between gap-sm rounded-card border border-hairline-soft bg-surface px-md py-sm text-left shadow-sm transition-colors duration-state-change hover:bg-surface-container-low"
          >
            <span className="flex min-w-0 items-center gap-sm">
              <User
                className="h-5 w-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span className="truncate text-title-md text-on-surface malayalam-text">
                <span className="sr-only">Customer: </span>
                {selectedCustomer ? selectedCustomer.name : "Walk-in"}
              </span>
              {selectedCustomer && selectedCustomer.balancePaise > 0 && (
                <span className="inline-flex shrink-0 items-center gap-xs rounded-chip bg-danger-container px-sm py-0.5 text-label-sm text-on-danger-container tabular-nums">
                  <AlertCircle
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{formatPaise(selectedCustomer.balancePaise)} due</span>
                </span>
              )}
            </span>
            <ChevronDown
              className="h-5 w-5 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </button>

          {/* Items list */}
          <ul aria-label="Cart items" className="flex flex-col gap-sm">
            {items.map((item) => {
              const lineTotal = getCartItemLineTotalPaise(item);
              const isAmountMode = item.entryMode === "amount";
              const qtyLabel = isAmountMode
                ? `~${formatDerivedWeightLabel(item.quantity)}`
                : item.unit === "kg"
                  ? formatGrams(item.quantity)
                  : `${item.quantity} ${item.unit}`;
              const hasValidImg = Boolean(
                item.imageUrl && failedUrls[item.id] !== item.imageUrl,
              );
              const imgSrc = hasValidImg
                ? item.imageUrl!
                : PRODUCT_IMAGE_PLACEHOLDER;
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-md">
                    <img
                      src={imgSrc}
                      alt=""
                      width={48}
                      height={48}
                      onError={() => {
                        if (item.imageUrl) {
                          setFailedUrls((prev) => ({
                            ...prev,
                            [item.id]: item.imageUrl!,
                          }));
                        }
                      }}
                      className="h-12 w-12 shrink-0 rounded-button border border-outline-variant bg-surface-container object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-title-md text-on-surface malayalam-text">
                        {item.productName}
                      </p>
                      <p className="text-body-md text-on-surface-variant malayalam-text tabular-nums">
                        {isAmountMode
                          ? `${formatPaise(lineTotal)} (about ${formatDerivedWeightLabel(item.quantity)} at ${formatRate(item.unitPricePaise, item.unit)})`
                          : `${qtyLabel} • ${formatRate(item.unitPricePaise, item.unit)}`}
                        {item.variants.length > 0
                          ? ` • ${item.variants.join(", ")}`
                          : ""}
                      </p>
                      <p className="text-label-lg text-primary tabular-nums">
                        {formatPaise(lineTotal)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Edit ${item.productName} ${qtyLabel}`}
                      onClick={() => {
                        setSaveError(null);
                        onEditItem(item);
                      }}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button text-on-surface-variant hover:bg-surface-container"
                    >
                      <Pencil className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Remove ${item.productName} ${qtyLabel}`}
                      onClick={() => {
                        setSaveError(null);
                        onRemoveItem(item.id);
                      }}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button text-danger hover:bg-danger-container/30"
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Order summary */}
          <section
            aria-label="Order summary"
            className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface-container-low p-md"
          >
            <div className="flex items-center justify-between gap-sm">
              <span className="text-body-lg text-on-surface-variant">
                Subtotal
              </span>
              <span className="text-title-md text-on-surface tabular-nums">
                {formatPaise(subtotalPaise)}
              </span>
            </div>

            {canDiscount && (
              <div className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <label
                    htmlFor={discountInputId}
                    className="text-body-lg text-on-surface-variant"
                  >
                    Discount
                  </label>
                  <div className="flex flex-wrap items-center gap-xs">
                    <input
                      id={discountInputId}
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={discountInput}
                      disabled={saving}
                      aria-invalid={discountInvalid ? true : undefined}
                      aria-describedby={
                        discountInvalid ? discountErrorId : undefined
                      }
                      onChange={(event) => {
                        setSaveError(null);
                        setDiscountInput(
                          event.target.value.replace(/[^0-9.]/g, ""),
                        );
                      }}
                      className={cn(
                        "min-h-touch-min w-24 rounded-button border bg-surface px-md py-sm text-right text-label-lg text-on-surface tabular-nums focus:border-primary",
                        discountInvalid ? "border-danger" : "border-outline",
                      )}
                    />
                    <div className="min-w-[104px]">
                      <SegmentedControl
                        label="Discount unit"
                        value={discountMode}
                        onChange={setDiscountMode}
                        options={[
                          { value: "inr", label: "₹", disabled: saving },
                          { value: "pct", label: "%", disabled: saving },
                        ]}
                      />
                    </div>
                  </div>
                </div>
                {discountInvalid && (
                  <p
                    id={discountErrorId}
                    role="alert"
                    className="text-right text-label-sm text-danger"
                  >
                    Enter a valid discount (up to 2 decimals)
                  </p>
                )}
              </div>
            )}

            <div className="flex items-baseline justify-between gap-sm border-t border-outline-variant pt-sm">
              <span className="text-title-lg text-on-surface">Total</span>
              <span
                data-testid="cart-total"
                aria-live="polite"
                aria-atomic="true"
                className="text-display-lg text-on-surface tabular-nums"
              >
                {formatPaise(totalPaise)}
              </span>
            </div>
          </section>

          {/* Payment mode */}
          <section aria-label="Payment mode" className="flex flex-col gap-sm">
            <h3 className="text-title-md text-on-surface">Payment mode</h3>
            <div className="grid grid-cols-2 gap-sm min-[380px]:grid-cols-4">
              {PAYMENT_MODES.map(({ key, label, icon: Icon }) => {
                const selected = paymentMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    aria-pressed={selected}
                    onClick={() => {
                      setPaymentMode(key);
                      setSaveError(null);
                    }}
                    className={cn(
                      "flex min-h-[64px] flex-col items-center justify-center gap-xs rounded-button border px-xs py-sm text-label-md transition-colors duration-state-change",
                      selected
                        ? "border-2 border-primary bg-primary-container text-on-primary-container"
                        : "border-outline bg-surface text-on-surface hover:bg-surface-container",
                    )}
                  >
                    <span className="flex items-center gap-xs">
                      {selected && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    </span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMode === "split" && (
              <div className="flex flex-col gap-sm pt-xs">
                <TextField
                  label="Paid now (₹)"
                  name="paidAmount"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 200"
                  value={paidInput}
                  disabled={saving}
                  error={
                    splitPaidInvalid
                      ? "Paid amount cannot exceed total."
                      : undefined
                  }
                  leftAdornment={<span className="text-title-md">₹</span>}
                  onChange={(event) => {
                    setSaveError(null);
                    setPaidInput(event.target.value.replace(/[^0-9.]/g, ""));
                  }}
                  className="text-title-lg font-bold tabular-nums"
                />
                <div
                  role="status"
                  className="flex items-center justify-between rounded-card border border-outline-variant bg-surface-container-low px-md py-sm tabular-nums"
                >
                  <span className="text-label-lg text-on-surface-variant">
                    Due balance
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-xs text-title-lg font-bold",
                      duePaise > 0 ? "text-danger" : "text-success",
                    )}
                  >
                    {duePaise > 0 && (
                      <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{formatPaise(duePaise)}</span>
                  </span>
                </div>
              </div>
            )}

            {creditNeedsCustomer && (
              <Alert variant="danger">Choose a customer for credit</Alert>
            )}
          </section>

          {canCreateOrder && onOrderCreated && (
            <TextField
              label="Butcher note (for open order)"
              placeholder="e.g. Curry cut, pack separately"
              maxLength={200}
              value={orderNotes}
              disabled={isBusy}
              onChange={(e) => setOrderNotes(e.target.value)}
            />
          )}
        </div>
      )}
    </BottomSheet>

    <InvoicePreviewSheet
      isOpen={previewOpen}
      onClose={() => setPreviewOpen(false)}
      invoice={previewInvoice}
      title="Bill preview"
    />
    </>
  );
}
