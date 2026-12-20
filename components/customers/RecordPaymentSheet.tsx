"use client";

import { AlertTriangle, Banknote, CheckCircle2, QrCode } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { Alert, BottomSheet, Button, NumberPad } from "@/components/ui";
import { paiseToRupeeInput, parseRupeesToPaise } from "@/lib/catalog/validation";
import { cn } from "@/lib/cn";
import type { PaymentRecordMode } from "@/lib/customers/validation";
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

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type InnerProps = {
  customerId: string;
  customerName: string;
  currentBalancePaise: number;
  amountInputRef: React.RefObject<HTMLInputElement | null>;
  formId: string;
  submitting: boolean;
  onSubmittingChange: (val: boolean) => void;
  onRecorded: (result: RecordedPaymentResult) => void;
};

function RecordPaymentForm({
  customerId,
  customerName,
  currentBalancePaise,
  amountInputRef,
  formId,
  submitting,
  onSubmittingChange,
  onRecorded,
}: InnerProps) {
  const noteId = useId();
  const amountId = useId();
  const advanceCheckId = useId();

  const initialRaw =
    currentBalancePaise > 0 ? paiseToRupeeInput(currentBalancePaise) : "";
  const [rawAmount, setRawAmount] = useState(initialRaw);
  const [mode, setMode] = useState<PaymentRecordMode>("cash");
  const [note, setNote] = useState("");
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep a single idempotency key per distinct payment payload so retries never double-post
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const amountPaise = useMemo(
    () => parseRupeesToPaise(rawAmount) ?? 0,
    [rawAmount],
  );
  const owedPaise = Math.max(0, currentBalancePaise);
  const advancePaise = amountPaise > owedPaise ? amountPaise - owedPaise : 0;
  const requiresAdvanceConfirm = advancePaise > 0;

  const fullPaise = owedPaise;
  const halfPaise = owedPaise > 1 ? Math.round(owedPaise / 2) : 0;

  function updateRawAmount(next: string) {
    setRawAmount(next);
    setConfirmAdvance(false);
    if (error) setError(null);
  }

  function handlePadKey(key: string) {
    if (submitting) return;
    if (key === "clear") {
      updateRawAmount("");
      return;
    }
    if (key === "backspace") {
      updateRawAmount(rawAmount.slice(0, -1));
      return;
    }
    if (key === ".") {
      if (rawAmount.includes(".")) return;
      updateRawAmount(rawAmount ? `${rawAmount}.` : "0.");
      return;
    }
    if (!/^\d$/.test(key)) return;
    if (rawAmount.includes(".")) {
      const decimals = rawAmount.split(".")[1] ?? "";
      if (decimals.length >= 2) return;
    }
    const candidate = rawAmount === "0" ? key : `${rawAmount}${key}`;
    if (candidate.length > 9) return;
    updateRawAmount(candidate);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;

    if (amountPaise <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }
    if (requiresAdvanceConfirm && !confirmAdvance) {
      setError("Confirm the advance warning before saving this payment.");
      return;
    }

    const cleanNote = note.trim();
    const sig = `${customerId}|${amountPaise}|${mode}|${cleanNote}`;
    if (!idemRef.current || idemRef.current.sig !== sig) {
      idemRef.current = { sig, key: generateIdempotencyKey() };
    }

    onSubmittingChange(true);
    setError(null);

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
        setError(
          payload?.error ??
            "Could not save payment. Check your internet and try again.",
        );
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
      setError("Could not save payment. Check your internet and try again.");
    } finally {
      onSubmittingChange(false);
    }
  }

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-md"
    >
      <p className="text-body-md text-on-surface-variant malayalam-text">
        {customerName} •{" "}
        {currentBalancePaise > 0
          ? `Due ${formatPaise(currentBalancePaise)}`
          : currentBalancePaise < 0
            ? `Advance ${formatPaise(Math.abs(currentBalancePaise))}`
            : "Paid up"}
      </p>

      {error && <Alert variant="danger">{error}</Alert>}

      {/* Amount readout */}
      <div className="flex flex-col gap-xs">
        <label htmlFor={amountId} className="sr-only">
          Payment amount in rupees
        </label>
        <div className="relative flex items-center">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-4 text-headline-md text-on-surface-variant"
          >
            ₹
          </span>
          <input
            ref={amountInputRef}
            id={amountId}
            type="text"
            inputMode="decimal"
            aria-label="Payment amount"
            value={rawAmount}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^0-9.]/g, "");
              if (/^\d*(?:\.\d{0,2})?$/.test(cleaned)) {
                updateRawAmount(cleaned);
              }
            }}
            placeholder="0"
            disabled={submitting}
            className="min-h-touch-min w-full rounded-button border border-outline bg-surface py-sm pl-9 pr-lg text-right text-display-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
          />
        </div>
      </div>

      {/* Quick chips: Full / Half when balance > 0 */}
      {owedPaise > 0 && (
        <div className="grid grid-cols-2 gap-sm">
          <button
            type="button"
            disabled={submitting}
            aria-pressed={amountPaise === fullPaise}
            onClick={() => updateRawAmount(paiseToRupeeInput(fullPaise))}
            className={cn(
              "min-h-touch-min rounded-chip px-md py-xs text-label-md tabular-nums transition-colors duration-state-change",
              amountPaise === fullPaise
                ? "bg-primary text-on-primary"
                : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container",
            )}
          >
            Full ({formatPaise(fullPaise)})
          </button>
          <button
            type="button"
            disabled={submitting}
            aria-pressed={amountPaise === halfPaise}
            onClick={() => updateRawAmount(paiseToRupeeInput(halfPaise))}
            className={cn(
              "min-h-touch-min rounded-chip px-md py-xs text-label-md tabular-nums transition-colors duration-state-change",
              amountPaise === halfPaise
                ? "bg-primary text-on-primary"
                : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container",
            )}
          >
            Half ({formatPaise(halfPaise)})
          </button>
        </div>
      )}

      {/* Advance warning when payment exceeds due balance */}
      {requiresAdvanceConfirm && (
        <div
          role="alert"
          className="flex flex-col gap-sm rounded-card border border-accent bg-accent-container p-md text-on-accent-container"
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
              onChange={(e) => {
                setConfirmAdvance(e.target.checked);
                if (error) setError(null);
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
        className="grid grid-cols-2 gap-sm"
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
              : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container",
          )}
        >
          <Banknote className="h-5 w-5" aria-hidden="true" />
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
              : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container",
          )}
        >
          <QrCode className="h-5 w-5" aria-hidden="true" />
          <span>UPI</span>
        </button>
      </div>

      {/* Optional note */}
      <div className="flex flex-col gap-xs">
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
          className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-lg py-sm text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
        />
      </div>

      <NumberPad
        onDigit={handlePadKey}
        onBackspace={() => handlePadKey("backspace")}
        onDecimal={() => handlePadKey(".")}
        leftKey="decimal"
        label="Payment keypad"
        disabled={submitting}
      />
    </form>
  );
}

export function RecordPaymentSheet({
  isOpen,
  customerId,
  customerName,
  currentBalancePaise,
  onClose,
  onRecorded,
}: Props) {
  const formId = useId();
  const amountInputRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Record payment"
      initialFocusRef={amountInputRef}
      disableClose={submitting}
      footer={
        <Button
          type="submit"
          form={formId}
          variant="commit"
          size="lg"
          fullWidth
          disabled={submitting}
          leftIcon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
        >
          {submitting ? "Saving payment..." : "Save payment"}
        </Button>
      }
    >
      {isOpen && (
        <RecordPaymentForm
          key={`${customerId}-${currentBalancePaise}`}
          customerId={customerId}
          customerName={customerName}
          currentBalancePaise={currentBalancePaise}
          amountInputRef={amountInputRef}
          formId={formId}
          submitting={submitting}
          onSubmittingChange={setSubmitting}
          onRecorded={onRecorded}
        />
      )}
    </BottomSheet>
  );
}
