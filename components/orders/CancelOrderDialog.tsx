"use client";

import { AlertCircle, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import {
  Alert,
  Button,
  Chip,
  Dialog,
  ErrorRetry,
  Switch,
  TextField,
} from "@/components/ui";
import type { OrderStatus } from "@/lib/format";
import { ORDER_CANCEL_REASON_PRESETS } from "@/lib/orders/validation";

type Props = {
  isOpen: boolean;
  tokenNumber: string;
  orderStatus: OrderStatus;
  cancelling: boolean;
  error: string | null;
  canRetry: boolean;
  onClose: () => void;
  onConfirm: (reason: string, isWaste: boolean) => void;
};

export function CancelOrderDialog({
  isOpen,
  tokenNumber,
  orderStatus,
  cancelling,
  error,
  canRetry,
  onClose,
  onConfirm,
}: Props) {
  const afterPrep = orderStatus === "preparing" || orderStatus === "ready";
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [isWaste, setIsWaste] = useState<boolean>(afterPrep);
  const [reasonError, setReasonError] = useState<string | null>(null);

  function handleClose() {
    if (cancelling) return;
    setReason("");
    setReasonError(null);
    onClose();
  }

  function handleSubmit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError("Enter a reason to cancel this order.");
      return;
    }
    setReasonError(null);
    onConfirm(trimmed, afterPrep ? isWaste : false);
  }

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleClose}
      title={`Cancel ${tokenNumber}?`}
      description={
        afterPrep
          ? "Preparation has already started. Cancelled orders never use a bill number."
          : "This order will be marked cancelled and never uses a bill number."
      }
      footer={
        <div className="grid grid-cols-1 gap-sm min-[340px]:grid-cols-2">
          <Button
            type="button"
            variant="outlined"
            disabled={cancelling}
            onClick={handleClose}
          >
            Keep order
          </Button>
          <Button
            type="button"
            variant="danger"
            isLoading={cancelling}
            loadingText="Cancelling..."
            leftIcon={<Trash2 className="h-5 w-5" aria-hidden="true" />}
            onClick={handleSubmit}
          >
            Confirm cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-md">
        {error &&
          (canRetry ? (
            <ErrorRetry message={error} onRetry={handleSubmit} />
          ) : (
            <Alert variant="danger">{error}</Alert>
          ))}

        {afterPrep && (
          <Alert variant="info">
            Chicken preparation has started for {tokenNumber}. Confirm whether
            cut meat counts as waste.
          </Alert>
        )}

        <div className="flex flex-wrap gap-xs">
          {ORDER_CANCEL_REASON_PRESETS.map((preset) => (
            <Chip
              key={preset}
              selected={reason === preset}
              disabled={cancelling}
              onClick={() => {
                setReason(preset);
                setReasonError(null);
              }}
            >
              {preset}
            </Chip>
          ))}
        </div>

        <TextField
          id={reasonId}
          label="Cancel reason"
          placeholder="e.g. Customer left"
          maxLength={200}
          value={reason}
          error={reasonError ?? undefined}
          disabled={cancelling}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError(null);
          }}
        />

        {afterPrep && (
          <div className="rounded-card border border-outline-variant bg-surface-container-low px-md py-xs">
            <Switch
              label="Count cut meat as waste"
              description="Turn off only if packed meat can still be resold"
              checked={isWaste}
              disabled={cancelling}
              onCheckedChange={setIsWaste}
            />
          </div>
        )}

        {reasonError && (
          <span className="sr-only" role="alert">
            <AlertCircle aria-hidden="true" />
            {reasonError}
          </span>
        )}
      </div>
    </Dialog>
  );
}
