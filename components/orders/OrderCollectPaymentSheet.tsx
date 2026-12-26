"use client";

import {
  AlertCircle,
  Banknote,
  Check,
  ChevronDown,
  FileText,
  QrCode,
  ReceiptText,
  Split,
  User,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { InvoicePreviewSheet } from "@/components/invoice/InvoicePreviewSheet";
import { CustomerPickerSheet } from "@/components/sales/CustomerPickerSheet";
import {
  Alert,
  BottomSheet,
  Button,
  ErrorRetry,
  SegmentedControl,
  TextField,
} from "@/components/ui";
import { parseRupeesToPaise } from "@/lib/catalog/validation";
import { cn } from "@/lib/cn";
import {
  formatDerivedWeightLabel,
  formatGrams,
  formatPaise,
} from "@/lib/format";
import { buildInvoicePreviewData } from "@/lib/invoice/template";
import type { OrderSummaryView } from "@/lib/orders/queries";
import type { SellCustomer } from "@/lib/sales/queries";
import {
  computeDiscountPaise,
  type DiscountMode,
  type PaymentMode,
} from "@/lib/sales/validation";

type Props = {
  isOpen: boolean;
  order: OrderSummaryView | null;
  customers: SellCustomer[];
  canDiscount: boolean;
  storeBranding?: {
    storeName: string;
    storeAddress?: string;
    storePhone?: string;
    billHeader?: string;
    billFooter?: string;
  };
  onClose: () => void;
  onCompleted?: (saleId: string) => void;
  onOrderConflict?: () => void;
};

type CompleteApiResponse = {
  sale?: {
    id: string;
    billNumber: string;
  };
  error?: string;
  code?: string;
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

export function OrderCollectPaymentSheet({
  isOpen,
  order,
  customers: initialCustomers,
  canDiscount,
  storeBranding,
  onClose,
  onCompleted,
  onOrderConflict,
}: Props) {
  if (!order) return null;

  return (
    <OrderCollectPaymentSheetInner
      key={`${order.id}:${order.version}:${order.totalPaise}`}
      isOpen={isOpen}
      order={order}
      initialCustomers={initialCustomers}
      canDiscount={canDiscount}
      storeBranding={storeBranding}
      onClose={onClose}
      onCompleted={onCompleted}
      onOrderConflict={onOrderConflict}
    />
  );
}

function OrderCollectPaymentSheetInner({
  isOpen,
  order,
  initialCustomers,
  canDiscount,
  storeBranding,
  onClose,
  onCompleted,
  onOrderConflict,
}: {
  isOpen: boolean;
  order: OrderSummaryView;
  initialCustomers: SellCustomer[];
  canDiscount: boolean;
  storeBranding?: {
    storeName: string;
    storeAddress?: string;
    storePhone?: string;
    billHeader?: string;
    billFooter?: string;
  };
  onClose: () => void;
  onCompleted?: (saleId: string) => void;
  onOrderConflict?: () => void;
}) {
  const router = useRouter();
  const discountInputId = useId();
  const savingRef = useRef(false);
  const requestIdRef = useRef<{ sig: string; id: string } | null>(null);

  const [addedCustomers, setAddedCustomers] = useState<SellCustomer[]>([]);
  const customers = useMemo(
    () => [...addedCustomers, ...initialCustomers],
    [addedCustomers, initialCustomers],
  );

  const [selectedCustomer, setSelectedCustomer] = useState<SellCustomer | null>(
    () => customers.find((c) => c.id === order.customerId) ?? null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("inr");
  const [discountRaw, setDiscountRaw] = useState(
    order.discountPaise > 0 ? String(order.discountPaise / 100) : "",
  );
  const [splitPaidRaw, setSplitPaidRaw] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  const subtotalPaise = order.subtotalPaise;
  const discountPaise = canDiscount
    ? computeDiscountPaise(subtotalPaise, discountRaw, discountMode)
    : order.discountPaise;
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);

  const splitParsed = parseRupeesToPaise(splitPaidRaw);
  const splitPaidPaise =
    paymentMode === "split"
      ? Math.min(totalPaise, Math.max(0, splitParsed ?? 0))
      : paymentMode === "credit"
        ? 0
        : totalPaise;
  const duePaise =
    paymentMode === "credit"
      ? totalPaise
      : paymentMode === "split"
        ? Math.max(0, totalPaise - splitPaidPaise)
        : 0;

  const needsCustomer =
    (paymentMode === "credit" || (paymentMode === "split" && duePaise > 0)) &&
    !selectedCustomer;
  const zeroCredit = paymentMode === "credit" && totalPaise <= 0;
  const invalidSplit =
    paymentMode === "split" &&
    (splitPaidRaw.trim() === "" ||
      splitParsed === null ||
      splitParsed > totalPaise);

  const canComplete = !saving && !needsCustomer && !zeroCredit && !invalidSplit;

  const previewInvoice = useMemo(
    () =>
      buildInvoicePreviewData({
        storeName: storeBranding?.storeName ?? "Chicken Shop POS",
        storeAddress: storeBranding?.storeAddress,
        storePhone: storeBranding?.storePhone,
        billHeader: storeBranding?.billHeader,
        billFooter: storeBranding?.billFooter,
        staffName: order.completedByName ?? order.preparedByName ?? order.createdByName,
        customerName: selectedCustomer?.name ?? order.customerName,
        customerPhone: selectedCustomer?.phone ?? order.customerPhone,
        customerBalancePaise: selectedCustomer?.balancePaise ?? null,
        paymentMode,
        discountPaise,
        paidPaise: splitPaidPaise,
        items: order.items.map((item) => ({
          id: item.id,
          productName: item.productName,
          unit: item.unit,
          unitPricePaise: item.unitPricePaise,
          entryMode: item.entryMode,
          quantity:
            item.entryMode === "amount"
              ? item.plannedQuantity
              : item.pricingBasis === "live_weight"
                ? item.plannedQuantity
                : (item.finalQuantity ?? item.plannedQuantity),
          lineTotalPaise:
            item.entryMode === "amount" ? item.lineTotalPaise : undefined,
          variants: item.variants,
          actualWeightG:
            item.entryMode === "amount" && item.finalQuantity != null
              ? item.finalQuantity
              : null,
        })),
        })),
      }),
    [
      storeBranding,
      order,
      selectedCustomer,
      paymentMode,
      discountPaise,
      splitPaidPaise,
    ],
  );

  function getCompleteRequestId(): string {
    const sig = `${order.id}:${order.version}:${paymentMode}:${discountPaise}:${splitPaidPaise}:${selectedCustomer?.id ?? ""}`;
    if (requestIdRef.current && requestIdRef.current.sig === sig) {
      return requestIdRef.current.id;
    }
    const id = globalThis.crypto.randomUUID();
    requestIdRef.current = { sig, id };
    return id;
  }

  async function handleComplete() {
    if (savingRef.current || !canComplete) return;
    savingRef.current = true;
    setSaving(true);
    setSubmitError(null);
    setIsConflict(false);

    try {
      const response = await fetch(`/api/orders/${order.id}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: order.version,
          customerId: selectedCustomer?.id ?? null,
          paymentMode,
          discountPaise,
          paidPaise: splitPaidPaise,
          completeRequestId: getCompleteRequestId(),
        }),
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as CompleteApiResponse;

      if (!response.ok || !body.sale) {
        if (response.status === 409) {
          setIsConflict(true);
        }
        setSubmitError(body.error ?? "Could not complete order. Try again.");
        return;
      }

      if (onCompleted) {
        onCompleted(body.sale.id);
      } else {
        router.push(`/sell/thank-you/${body.sale.id}`);
      }
      router.refresh();
    } catch {
      setSubmitError("Network error. Could not complete order.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <BottomSheet
        isOpen={isOpen && !pickerOpen && !previewOpen}
        onClose={saving ? () => {} : onClose}
        title={`Collect payment • ${order.tokenNumber}`}
        subtitle={`${order.items.length} ${order.items.length === 1 ? "item" : "items"}`}
        closeOnBackdropClick={!saving}
        footer={
          <div className="flex flex-col gap-xs">
            <div className="flex items-center justify-between">
              <span className="text-title-md text-on-surface-variant">
                Total to pay
              </span>
              <span
                aria-live="polite"
                className="text-headline-lg text-on-surface tabular-nums"
              >
                {formatPaise(totalPaise)}
              </span>
            </div>
            <div className="flex flex-col gap-xs min-[420px]:flex-row">
              <Button
                type="button"
                variant="commit"
                size="lg"
                fullWidth
                disabled={!canComplete}
                isLoading={saving}
                loadingText="Completing..."
                leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
                onClick={() => void handleComplete()}
              >
                Complete Sale
              </Button>
              <Button
                type="button"
                variant="outlined"
                disabled={saving}
                leftIcon={<FileText className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setPreviewOpen(true)}
                className="shrink-0"
              >
                Preview bill
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-md">
          {submitError &&
            (isConflict && onOrderConflict ? (
              <div className="flex flex-col gap-xs">
                <Alert variant="info">{submitError}</Alert>
                <Button
                  type="button"
                  variant="outlined"
                  onClick={() => {
                    onOrderConflict();
                    onClose();
                  }}
                >
                  Reload order
                </Button>
              </div>
            ) : (
              <ErrorRetry
                message={submitError}
                isRetrying={saving}
                onRetry={() => void handleComplete()}
              />
            ))}

          {/* Customer picker */}
          <button
            type="button"
            disabled={saving}
            onClick={() => setPickerOpen(true)}
            className="flex min-h-touch-min w-full items-center justify-between gap-sm rounded-card border border-hairline-soft bg-surface px-md py-sm text-left shadow-sm transition-colors duration-state-change hover:bg-surface-container-low"
          >
            <span className="flex min-w-0 items-center gap-sm">
              <User className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex min-w-0 flex-col">
                <span className="text-label-sm text-on-surface-variant">
                  Customer
                </span>
                <span className="truncate text-title-md text-on-surface malayalam-text">
                  {selectedCustomer ? selectedCustomer.name : "Walk-in"}
                </span>
              </span>
            </span>
            <ChevronDown
              className="h-5 w-5 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </button>

          {/* Items summary */}
          <div className="rounded-card border border-hairline-soft bg-surface-container-low p-sm">
            <ul className="divide-y divide-hairline-soft text-body-md">
              {order.items.map((item) => {
                const effQty =
                  item.pricingBasis === "live_weight"
                    ? item.plannedQuantity
                    : (item.finalQuantity ?? item.plannedQuantity);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-sm py-xs"
                  >
                    <span className="min-w-0 truncate text-on-surface malayalam-text">
                      {item.productName} (
                      {item.entryMode === "amount" ? (
                        <>
                          about {formatDerivedWeightLabel(item.plannedQuantity)}
                          {item.finalQuantity != null
                            ? ` • weighed ${formatGrams(item.finalQuantity)}`
                            : ""}
                        </>
                      ) : item.unit === "kg" ? (
                        formatGrams(effQty)
                      ) : (
                        `${effQty} ${item.unit}`
                      )}
                      )
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatPaise(item.lineTotalPaise)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {canDiscount && (
            <div className="flex flex-col gap-xs">
              <div className="flex items-center justify-between gap-sm">
                <label
                  htmlFor={discountInputId}
                  className="text-label-lg text-on-surface"
                >
                  Discount
                </label>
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
              <TextField
                id={discountInputId}
                label="Discount amount"
                placeholder={discountMode === "inr" ? "0" : "0%"}
                inputMode="decimal"
                value={discountRaw}
                disabled={saving}
                onChange={(e) =>
                  setDiscountRaw(e.target.value.replace(/[^0-9.]/g, ""))
                }
              />
            </div>
          )}

          {/* Payment mode */}
          <div className="flex flex-col gap-xs">
            <span className="text-label-lg text-on-surface">Payment mode</span>
            <div className="grid grid-cols-2 gap-sm">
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
                      setSubmitError(null);
                    }}
                    className={cn(
                      "flex min-h-touch-min items-center justify-center gap-xs rounded-button border px-md py-sm text-label-lg transition-colors duration-state-change",
                      selected
                        ? "border-2 border-primary bg-primary-container text-on-primary-container"
                        : "border-outline bg-surface text-on-surface hover:bg-surface-container",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMode === "split" && (
            <TextField
              label="Paid now (₹)"
              inputMode="decimal"
              placeholder="e.g. 200"
              value={splitPaidRaw}
              disabled={saving}
              onChange={(e) =>
                setSplitPaidRaw(e.target.value.replace(/[^0-9.]/g, ""))
              }
              hint={
                duePaise > 0
                  ? `Remaining ${formatPaise(duePaise)} goes to customer credit`
                  : undefined
              }
            />
          )}

          {needsCustomer && (
            <p
              role="alert"
              className="inline-flex items-center gap-xs rounded-button bg-danger-container px-md py-sm text-label-md text-on-danger-container"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Choose a customer for credit or unpaid balance.</span>
            </p>
          )}
        </div>
      </BottomSheet>

      <CustomerPickerSheet
        isOpen={pickerOpen}
        customers={customers}
        selectedCustomerId={selectedCustomer?.id ?? null}
        onClose={() => setPickerOpen(false)}
        onSelect={(customer) => {
          setSelectedCustomer(customer);
          setPickerOpen(false);
        }}
        onCustomerCreated={(newCustomer) => {
          setAddedCustomers((prev) => [newCustomer, ...prev]);
          setSelectedCustomer(newCustomer);
          setPickerOpen(false);
        }}
      />

      <InvoicePreviewSheet
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        invoice={previewInvoice}
        title={`Bill preview • ${order.tokenNumber}`}
      />
    </>
  );
}
