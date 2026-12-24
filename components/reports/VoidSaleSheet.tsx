"use client";

import { Ban } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Alert, BottomSheet, Button, Chip, TextField } from "@/components/ui";
import { formatPaise } from "@/lib/format";
import { VOID_REASON_PRESETS, voidSaleSchema } from "@/lib/reports/validation";

export type VoidSaleResult = {
  saleId: string;
  voidedAt: string;
  voidedBy: string;
  voidReason: string;
  reversedDuePaise: number;
};

type Props = {
  isOpen: boolean;
  saleId: string;
  billNumber: string;
  duePaise: number;
  onClose: () => void;
  onVoided: (result: VoidSaleResult) => void;
};

type InnerProps = {
  saleId: string;
  duePaise: number;
  formId: string;
  reasonRef: React.RefObject<HTMLInputElement | null>;
  submitting: boolean;
  onSubmittingChange: (v: boolean) => void;
  onVoided: (result: VoidSaleResult) => void;
};

function VoidSaleForm({
  saleId,
  duePaise,
  formId,
  reasonRef,
  submitting,
  onSubmittingChange,
  onVoided,
}: InnerProps) {
  const reasonId = useId();
  const submittingRef = useRef(false);
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;

    const parsed = voidSaleSchema.safeParse({ reason });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Enter a void reason.");
      setServerError(null);
      reasonRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    onSubmittingChange(true);
    setFieldError(null);
    setServerError(null);

    try {
      const response = await fetch(`/api/sales/${saleId}/void`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: parsed.data.reason }),
      });

      const payload = (await response.json().catch(() => null)) as
        | (VoidSaleResult & { error?: string })
        | null;

      if (!response.ok || !payload?.voidedAt) {
        setServerError(payload?.error ?? "Could not void sale. Try again.");
        return;
      }

      onVoided({
        saleId: payload.saleId,
        voidedAt: payload.voidedAt,
        voidedBy: payload.voidedBy,
        voidReason: payload.voidReason,
        reversedDuePaise: payload.reversedDuePaise,
      });
    } catch {
      setServerError("Could not void sale. Check your internet and try again.");
    } finally {
      submittingRef.current = false;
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
      <Alert
        variant="danger"
        title={
          duePaise > 0
            ? `Remove ${formatPaise(duePaise)} from customer's due`
            : "Voided bills cannot be restored"
        }
      >
        {duePaise > 0
          ? `Voiding this bill will take ${formatPaise(duePaise)} off the customer's pending balance. Voided bills cannot be restored.`
          : "This bill will be marked cancelled in your sales reports."}
      </Alert>

      {serverError && <Alert variant="danger">{serverError}</Alert>}

      <div className="flex flex-col gap-xs">
        <span className="text-label-lg text-on-surface">Reason (required)</span>
        <div
          role="group"
          aria-label="Common void reasons"
          className="flex flex-wrap gap-sm"
        >
          {VOID_REASON_PRESETS.map((preset) => (
            <Chip
              key={preset}
              selected={reason.trim() === preset}
              disabled={submitting}
              onClick={() => {
                setReason(preset);
                setFieldError(null);
                setServerError(null);
              }}
            >
              {preset}
            </Chip>
          ))}
        </div>
      </div>

      <TextField
        ref={reasonRef}
        id={reasonId}
        label="Void reason"
        placeholder="e.g. Wrong weight entered"
        value={reason}
        error={fieldError ?? undefined}
        onChange={(e) => {
          setReason(e.target.value);
          if (fieldError) setFieldError(null);
          if (serverError) setServerError(null);
        }}
        maxLength={200}
        required
        disabled={submitting}
        className="malayalam-text"
      />
    </form>
  );
}

export function VoidSaleSheet({
  isOpen,
  saleId,
  billNumber,
  duePaise,
  onClose,
  onVoided,
}: Props) {
  const formId = useId();
  const reasonRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Void bill ${billNumber}`}
      initialFocusRef={reasonRef}
      disableClose={submitting}
      closeOnBackdropClick={!submitting}
      footer={
        <Button
          type="submit"
          form={formId}
          variant="danger"
          size="lg"
          fullWidth
          isLoading={submitting}
          loadingText="Voiding sale..."
          leftIcon={<Ban className="h-5 w-5" aria-hidden="true" />}
        >
          Confirm void sale
        </Button>
      }
    >
      {isOpen && (
        <VoidSaleForm
          key={saleId}
          saleId={saleId}
          duePaise={duePaise}
          formId={formId}
          reasonRef={reasonRef}
          submitting={submitting}
          onSubmittingChange={setSubmitting}
          onVoided={onVoided}
        />
      )}
    </BottomSheet>
  );
}
