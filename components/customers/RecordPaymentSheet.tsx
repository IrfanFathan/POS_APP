"use client";

import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  QrCode,
} from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { Alert, BottomSheet, Button, NumberPad } from "@/components/ui";
import { paiseToRupeeInput } from "@/lib/catalog/validation";
import { cn } from "@/lib/cn";
import {
  generateRequestKey,
  MAX_PAYMENT_PAISE,
  parsePaymentRupeesToPaise,
  type PaymentRecordMode,
} from "@/lib/customers/validation";
import { formatPaise } from "@/lib/format";

export type RecordedPaymentResult = {
  id: string;
  amountPaise: number;
  paymentMode: PaymentRecordMode;
  note: string;
  createdAt: string;
  customerBalancePaise: number;
  replayed: boolean;
};

type Props = {
  isOpen: boolean;
  customerId: string;
  customerName: string;
  currentBalancePaise: number;
  onClose: () => void;
  onRecorded: (result: RecordedPaymentResult) => void;
};

function RecordPaymentSheetInner({
  isOpen,
  customerId,
  customerName,
  currentBalancePaise,
  onClose,
  onRecorded,
}: Props) {
  const formId = useId();
  const noteId = useId();
  const amountId = useId();
  const errorId = useId();
  const advanceCheckId = useId();
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const initialRaw =
    currentBalancePaise > 0 ? paiseToRupeeInput(currentBalancePaise) : "";
  const [rawAmount, setRawAmount] = useState(initialRaw);
  const [mode, setMode] = useState<PaymentRecordMode>("cash");
  const [note, setNote] = useState("");
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    field: "amount" | "advance" | "form";
  } | null>(null);
  const error = errorState?.message ?? null;

  // Stable idempotency key per distinct payment payload so retries never double-post
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const parsedPaise = useMemo(
    () => parsePaymentRupeesToPaise(rawAmount),
    [rawAmount],
  );
  const amountPaise = parsedPaise ?? 0;
  const trimmedRaw = rawAmount.trim();
  const hasTrailingDot = /^\d+\.$/.test(trimmedRaw);
  const amountTooLarge =
    trimmedRaw !== "" &&
    trimmedRaw !== "." &&
    !hasTrailingDot &&
    parsedPaise === null;

  const owedPaise = Math.max(0, currentBalancePaise);
  const advancePaise = amountPaise > owedPaise ? amountPaise - owedPaise : 0;
  const requiresAdvanceConfirm = advancePaise > 0;

  const fullPaise = owedPaise;
  const halfPaise = Math.round(owedPaise / 2);

  function setAmountAndClear(next: string) {
    setRawAmount(next);
    setConfirmAdvance(false);
    setErrorState(null);
  }

  function handlePadKey(key: string) {
    if (submittingRef.current) return;
    setConfirmAdvance(false);
    setErrorState(null);

    if (key === "clear") {
      setRawAmount("");
      return;
    }
    if (key === "backspace") {
      setRawAmount((prev) => prev.slice(0, -1));
      return;
    }
    if (key === ".") {
      setRawAmount((prev) => {
        if (prev.includes(".")) return prev;
        return prev ? `${prev}.` : "0.";
      });
      return;
    }
    if (!/^\d$/.test(key)) return;
    setRawAmount((prev) => {
      if (prev.includes(".")) {
        const decimals = prev.split(".")[1] ?? "";
        if (decimals.length >= 2) return prev;
      }
      const candidate = prev === "0" ? key : `${prev}${key}`;
      if (candidate.length > 10) return prev;
      return candidate;
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;

    if (hasTrailingDot) {
      setErrorState({
        message: "Enter a valid payment amount.",
        field: "amount",
      });
      return;
    }
    if (amountTooLarge) {
      setErrorState({
        message: `Payment amount cannot exceed ${formatPaise(MAX_PAYMENT_PAISE)}.`,
        field: "amount",
      });
      return;
    }
    if (amountPaise <= 0) {
      setErrorState({
        message: "Enter a payment amount greater than zero.",
        field: "amount",
      });
      return;
    }
    if (requiresAdvanceConfirm && !confirmAdvance) {
      setErrorState({
        message: "Confirm the advance warning before saving this payment.",
        field: "advance",
      });
      return;
    }

    const cleanNote = note.trim();
    const sig = `${customerId}|${amountPaise}|${mode}|${cleanNote}`;
    if (!idemRef.current || idemRef.current.sig !== sig) {
      idemRef.current = { sig, key: generateRequestKey() };
    }

    submittingRef.current = true;
    setSubmitting(true);
    setErrorState(null);

    try {
      const response = await fetch(`/api/customers/${customerId}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amountPaise,
          paymentMode: mode,
          note: cleanNote,
          idempotencyKey: idemRef.current.key,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        entry?: {
          id: string;
          amountPaise: number;
          paymentMode: PaymentRecordMode;
          note: string;
          createdAt: string;
        };
        customerBalancePaise?: number;
        replayed?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.entry) {
        setErrorState({
          message:
            payload?.error ??
            "Could not save payment. Check your internet and try again.",
          field: "form",
        });
        return;
      }

      onRecorded({
        id: payload.entry.id,
        amountPaise: payload.entry.amountPaise,
        paymentMode: payload.entry.paymentMode,
        note: payload.entry.note,
        createdAt: payload.entry.createdAt,
        customerBalancePaise: Number(payload.customerBalancePaise ?? 0),
        replayed: Boolean(payload.replayed),
      });
    } catch {
      setErrorState({
        message: "Could not save payment. Check your internet and try again.",
        field: "form",
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const balanceSubtitle = `${customerName} • ${
    currentBalancePaise > 0
      ? `Due ${formatPaise(currentBalancePaise)}`
      : currentBalancePaise < 0
        ? `Advance ${formatPaise(Math.abs(currentBalancePaise))}`
        : "Paid up"
  }`;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      compact
      size="lg"
      title="Record payment"
      subtitle={balanceSubtitle}
      disableClose={submitting}
      closeOnBackdropClick={!submitting}
      pinnedSubheader={
        <div className="flex flex-col gap-xs">
          <label htmlFor={amountId} className="sr-only">
            Payment amount in rupees
          </label>
          <div className="relative flex items-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 text-title-lg text-on-surface-variant"
            >
              ₹
            </span>
            <input
              id={amountId}
              form={formId}
              type="text"
              inputMode="decimal"
              value={rawAmount}
              maxLength={10}
              aria-invalid={errorState?.field === "amount" ? true : undefined}
              aria-describedby={
                errorState?.field === "amount" ? errorId : undefined
              }
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9.]/g, "");
                if (cleaned.length <= 10 && /^\d*(?:\.\d{0,2})?$/.test(cleaned)) {
                  setAmountAndClear(cleaned);
                }
              }}
              placeholder="0"
              disabled={submitting}
              className="min-h-touch-min w-full rounded-button border border-outline bg-surface py-0.5 pl-8 pr-md text-right text-headline-lg font-bold text-on-surface tabular-nums focus:border-primary disabled:opacity-60"
            />
          </div>
          <span
            data-testid="payment-amount-live"
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
          >
            {amountPaise > 0
              ? `Payment amount ${formatPaise(amountPaise)}`
              : "Payment amount empty"}
          </span>
        </div>
      }
      footer={
        <Button
          type="submit"
          form={formId}
          variant="commit"
          size="lg"
          fullWidth
          className="compact-sheet-cta"
          isLoading={submitting}
          loadingText="Saving payment..."
          leftIcon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
        >
          Save payment
        </Button>
      }
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-1 md:grid md:grid-cols-[minmax(0,1fr)_minmax(264px,0.95fr)] md:grid-rows-[auto_1fr] md:items-start md:gap-md"
      >
        <div className="flex flex-col gap-1 md:col-start-1 md:row-start-1 md:gap-sm">
          {error && (
            <Alert id={errorId} variant="danger">
              {error}
            </Alert>
          )}

          {/* Quick chips: Full / Half when balance > 0 */}
          {owedPaise > 0 && (
            <div
              className={cn(
                "grid gap-xs",
                halfPaise > 0 ? "grid-cols-2" : "grid-cols-1",
              )}
            >
              <button
                type="button"
                disabled={submitting}
                aria-pressed={amountPaise === fullPaise}
                onClick={() => setAmountAndClear(paiseToRupeeInput(fullPaise))}
                className={cn(
                  "inline-flex min-h-touch-min items-center justify-center gap-xs rounded-chip px-sm py-xs text-label-md tabular-nums transition-colors duration-state-change",
                  amountPaise === fullPaise
                    ? "bg-primary text-on-primary"
                    : "border border-outline bg-surface text-on-surface hover:bg-surface-container",
                )}
              >
                {amountPaise === fullPaise && (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">Full ({formatPaise(fullPaise)})</span>
              </button>
              {halfPaise > 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  aria-pressed={amountPaise === halfPaise}
                  onClick={() => setAmountAndClear(paiseToRupeeInput(halfPaise))}
                  className={cn(
                    "inline-flex min-h-touch-min items-center justify-center gap-xs rounded-chip px-sm py-xs text-label-md tabular-nums transition-colors duration-state-change",
                    amountPaise === halfPaise
                      ? "bg-primary text-on-primary"
                      : "border border-outline bg-surface text-on-surface hover:bg-surface-container",
                  )}
                >
                  {amountPaise === halfPaise && (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">Half ({formatPaise(halfPaise)})</span>
                </button>
              )}
            </div>
          )}

          {/* Advance warning when payment exceeds due balance */}
          {requiresAdvanceConfirm && (
            <div
              aria-live="polite"
              className="flex flex-col gap-xs rounded-card border border-accent bg-accent-container p-sm text-on-accent-container"
            >
              <div className="flex items-start gap-sm">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0"
                  aria-hidden="true"
                />
                <p className="text-body-md">
                  {owedPaise > 0
                    ? `This is ${formatPaise(advancePaise)} more than the due balance. It will be saved as an advance.`
                    : `${formatPaise(advancePaise)} will be saved as an advance credit for this customer.`}
                </p>
              </div>
              <label
                htmlFor={advanceCheckId}
                className="flex min-h-touch-min cursor-pointer items-center gap-sm text-label-lg"
              >
                <input
                  id={advanceCheckId}
                  type="checkbox"
                  checked={confirmAdvance}
                  aria-invalid={
                    errorState?.field === "advance" ? true : undefined
                  }
                  aria-describedby={
                    errorState?.field === "advance" ? errorId : undefined
                  }
                  onChange={(e) => {
                    setConfirmAdvance(e.target.checked);
                    if (errorState) setErrorState(null);
                  }}
                  disabled={submitting}
                  className="h-5 w-5 shrink-0 rounded border-outline accent-primary"
                />
                <span>Record {formatPaise(advancePaise)} as advance</span>
              </label>
            </div>
          )}

          {/* Mode selector: Cash / UPI */}
          <div
            role="group"
            aria-label="Payment mode"
            className="grid grid-cols-2 gap-xs"
          >
            <button
              type="button"
              aria-pressed={mode === "cash"}
              disabled={submitting}
              onClick={() => setMode("cash")}
              className={cn(
                "inline-flex min-h-touch-min items-center justify-center gap-xs rounded-button text-label-lg transition-colors duration-state-change",
                mode === "cash"
                  ? "border-2 border-primary bg-primary-container text-on-primary-container"
                  : "border border-outline bg-surface text-on-surface hover:bg-surface-container",
              )}
            >
              {mode === "cash" ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Banknote className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span>Cash</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === "upi"}
              disabled={submitting}
              onClick={() => setMode("upi")}
              className={cn(
                "inline-flex min-h-touch-min items-center justify-center gap-xs rounded-button text-label-lg transition-colors duration-state-change",
                mode === "upi"
                  ? "border-2 border-primary bg-primary-container text-on-primary-container"
                  : "border border-outline bg-surface text-on-surface hover:bg-surface-container",
              )}
            >
              {mode === "upi" ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <QrCode className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span>UPI</span>
            </button>
          </div>
        </div>

        {/* Keypad follows primary mode/chips directly in DOM and on phone */}
        <div className="md:col-start-2 md:row-start-1 md:row-span-2">
          <NumberPad
            compact
            onDigit={handlePadKey}
            onBackspace={() => handlePadKey("backspace")}
            onDecimal={() => handlePadKey(".")}
            leftKey="decimal"
            label="Payment keypad"
            disabled={submitting}
          />
        </div>

        {/* Optional note follows keypad in DOM and on phone (zero order-last mismatch) */}
        <div className="flex flex-col gap-xs md:col-start-1 md:row-start-2">
          <label htmlFor={noteId} className="sr-only">
            Optional payment note
          </label>
          <input
            id={noteId}
            type="text"
            maxLength={200}
            placeholder="Optional note (e.g. GPay ref)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
            className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-lg py-sm text-body-md text-on-surface malayalam-text placeholder:text-on-surface-variant focus:border-primary disabled:opacity-60"
          />
        </div>
      </form>
    </BottomSheet>
  );
}

export function RecordPaymentSheet(props: Props) {
  return props.isOpen ? (
    <RecordPaymentSheetInner key={props.customerId} {...props} />
  ) : null;
}
