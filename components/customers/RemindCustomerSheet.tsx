"use client";

import { MessageCircle } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Alert, BottomSheet } from "@/components/ui";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import {
  buildDefaultReminderMessage,
  buildWhatsAppReminderUrl,
  formatDisplayPhone,
  MAX_REMINDER_MESSAGE_LENGTH,
} from "@/lib/customers/validation";

type Props = {
  isOpen: boolean;
  customerName: string;
  customerPhone: string | null;
  storeName: string;
  balancePaise: number;
  reminderTemplate?: string;
  billFooter?: string;
  onClose: () => void;
};

type InnerProps = {
  customerPhone: string | null;
  initialMessage: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
};

function RemindForm({
  customerPhone,
  initialMessage,
  textareaRef,
}: InnerProps) {
  const fieldId = useId();
  const hintId = useId();
  const [message, setMessage] = useState(initialMessage);
  const waUrl = buildWhatsAppReminderUrl(customerPhone, message);
  const normalizedPhone = customerPhone
    ? normalizeIndianPhone(customerPhone)
    : null;
  const displayPhone = normalizedPhone
    ? formatDisplayPhone(customerPhone)
    : null;
  const disabledReason = !normalizedPhone
    ? "No phone number saved for this customer."
    : message.trim().length === 0
      ? "Enter a message to send."
      : null;

  return (
    <div className="flex flex-col gap-md">
      {!displayPhone && (
        <div id={hintId}>
          <Alert variant="info">No phone number saved for this customer.</Alert>
        </div>
      )}

      {displayPhone && (
        <p className="text-body-md text-on-surface-variant tabular-nums">
          Sending to {displayPhone}
        </p>
      )}

      <div className="flex flex-col gap-xs">
        <label htmlFor={fieldId} className="text-label-md text-on-surface">
          Message preview
        </label>
        <textarea
          ref={textareaRef}
          id={fieldId}
          rows={5}
          maxLength={MAX_REMINDER_MESSAGE_LENGTH}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full rounded-button border border-outline bg-surface p-md text-body-md text-on-surface malayalam-text focus:border-primary"
        />
      </div>

      <div className="flex flex-col gap-xs">
        {waUrl ? (
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button bg-success px-md py-sm text-center text-label-lg text-on-success transition-opacity duration-state-change hover:opacity-90 active:scale-[0.98]"
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Send on WhatsApp</span>
            <span className="sr-only"> (opens in new tab)</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            aria-describedby={disabledReason ? hintId : undefined}
            className="inline-flex min-h-[64px] w-full cursor-not-allowed items-center justify-center gap-sm rounded-button bg-surface-container-high px-md py-sm text-center text-label-lg text-on-surface-variant"
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Send on WhatsApp</span>
          </button>
        )}
        {disabledReason && displayPhone && (
          <p
            id={hintId}
            className="text-center text-body-md text-on-surface-variant"
          >
            {disabledReason}
          </p>
        )}
      </div>
    </div>
  );
}

export function RemindCustomerSheet({
  isOpen,
  customerName,
  customerPhone,
  storeName,
  balancePaise,
  reminderTemplate,
  billFooter,
  onClose,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const initialMessage = isOpen
    ? buildDefaultReminderMessage({
        customerName,
        storeName,
        balancePaise,
        reminderTemplate,
        billFooter,
      })
    : "";

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Remind on WhatsApp"
      initialFocusRef={textareaRef}
    >
      {isOpen && (
        <RemindForm
          key={`${customerName}:${storeName}:${customerPhone ?? "no-phone"}:${balancePaise}:${reminderTemplate ?? ""}:${billFooter ?? ""}`}
          customerPhone={customerPhone}
          initialMessage={initialMessage}
          textareaRef={textareaRef}
        />
      )}
    </BottomSheet>
  );
}
