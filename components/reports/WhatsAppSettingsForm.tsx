"use client";

import { Check, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { Alert, Button, ErrorRetry, Switch, TextField } from "@/components/ui";
import { DEFAULT_ORDER_READY_TEMPLATE } from "@/lib/orders/validation";
import type { WhatsAppSettingsData } from "@/lib/reports/queries";
import {
  DEFAULT_REMINDER_TEMPLATE,
  DEFAULT_THANK_YOU_TEMPLATE,
  renderTemplatePreview,
  whatsappSettingsSchema,
} from "@/lib/reports/validation";

type Props = {
  initialData: WhatsAppSettingsData;
};

function WhatsAppSettingsFormInner({ initialData }: Props) {
  const router = useRouter();
  const thanksId = useId();
  const thanksHintId = useId();
  const remindId = useId();
  const remindHintId = useId();
  const readyId = useId();
  const readyHintId = useId();
  const footerId = useId();
  const submittingRef = useRef(false);

  const [thanksTpl, setThanksTpl] = useState(
    initialData.whatsappTemplate || DEFAULT_THANK_YOU_TEMPLATE,
  );
  const [remindTpl, setRemindTpl] = useState(
    initialData.whatsappReminderTemplate || DEFAULT_REMINDER_TEMPLATE,
  );
  const [readyTpl, setReadyTpl] = useState(
    initialData.whatsappReadyTemplate || DEFAULT_ORDER_READY_TEMPLATE,
  );
  const [billFooter, setBillFooter] = useState(initialData.billFooter);
  const [askBeforeSend, setAskBeforeSend] = useState(
    initialData.whatsappAskBeforeSend,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const thanksPreview = renderTemplatePreview(thanksTpl, {
    customer: "Rahim Hotel",
    store: initialData.storeName,
    total: "₹850",
    due: "₹450",
  });

  const remindPreview = renderTemplatePreview(remindTpl, {
    customer: "Rahim Hotel",
    store: initialData.storeName,
    total: "₹850",
    due: "₹1,200",
  });

  const readyPreview = renderTemplatePreview(
    readyTpl.replace(/\{token\}/g, "T-12"),
    {
      customer: "Rahim Hotel",
      store: initialData.storeName,
      total: "₹480",
      due: "₹480",
    },
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;

    const parsed = whatsappSettingsSchema.safeParse({
      billFooter,
      whatsappTemplate: thanksTpl,
      whatsappReminderTemplate: remindTpl,
      whatsappReadyTemplate: readyTpl,
      whatsappAskBeforeSend: askBeforeSend,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your settings.");
      setSuccess(null);
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch("/api/store/whatsapp", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setError(payload?.error ?? "Could not save WhatsApp settings.");
        return;
      }

      setSuccess("WhatsApp and bill settings saved.");
      router.refresh();
    } catch {
      setError("Could not save WhatsApp settings. Check your internet.");
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-md"
    >
      {error && <Alert variant="danger">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      <section
        aria-label="Message templates"
        className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
      >
        <h2 className="text-title-md text-on-surface">Message templates</h2>

        <div className="flex flex-col gap-xs">
          <label htmlFor={thanksId} className="text-label-lg text-on-surface">
            Thank-you message template
          </label>
          <textarea
            id={thanksId}
            aria-describedby={thanksHintId}
            rows={3}
            maxLength={500}
            value={thanksTpl}
            disabled={saving}
            onChange={(e) => {
              setThanksTpl(e.target.value);
              setSuccess(null);
            }}
            className="w-full rounded-button border border-outline bg-surface px-md py-sm text-body-md text-on-surface malayalam-text transition-colors duration-state-change focus:border-on-surface disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant"
          />
          <span
            id={thanksHintId}
            className="text-label-sm text-on-surface-variant"
          >
            Placeholders: {"{customer}"}, {"{store}"}, {"{total}"}
          </span>
        </div>

        <div className="flex flex-col gap-xs">
          <label htmlFor={remindId} className="text-label-lg text-on-surface">
            Payment reminder template
          </label>
          <textarea
            id={remindId}
            aria-describedby={remindHintId}
            rows={3}
            maxLength={500}
            value={remindTpl}
            disabled={saving}
            onChange={(e) => {
              setRemindTpl(e.target.value);
              setSuccess(null);
            }}
            className="w-full rounded-button border border-outline bg-surface px-md py-sm text-body-md text-on-surface malayalam-text transition-colors duration-state-change focus:border-on-surface disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant"
          />
          <span
            id={remindHintId}
            className="text-label-sm text-on-surface-variant"
          >
            Placeholders: {"{customer}"}, {"{store}"}, {"{due}"}
          </span>
        </div>

        <div className="flex flex-col gap-xs">
          <label htmlFor={readyId} className="text-label-lg text-on-surface">
            Order ready message template
          </label>
          <textarea
            id={readyId}
            aria-describedby={readyHintId}
            rows={3}
            maxLength={500}
            value={readyTpl}
            disabled={saving}
            onChange={(e) => {
              setReadyTpl(e.target.value);
              setSuccess(null);
            }}
            className="w-full rounded-button border border-outline bg-surface px-md py-sm text-body-md text-on-surface malayalam-text transition-colors duration-state-change focus:border-on-surface disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant"
          />
          <span
            id={readyHintId}
            className="text-label-sm text-on-surface-variant"
          >
            Placeholders: {"{customer}"}, {"{token}"}, {"{store}"}, {"{total}"}
          </span>
        </div>
      </section>

      <section
        aria-label="Bill footer and sending"
        className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
      >
        <h2 className="text-title-md text-on-surface">
          Bill footer &amp; sending
        </h2>

        <TextField
          id={footerId}
          label="Bill footer note"
          value={billFooter}
          maxLength={160}
          disabled={saving}
          onChange={(e) => {
            setBillFooter(e.target.value);
            setSuccess(null);
          }}
          placeholder="e.g. Thank you for visiting!"
          hint="Shown at the bottom of printed and WhatsApp bills."
        />

        <div className="border-t border-hairline-soft pt-sm">
          <Switch
            checked={askBeforeSend}
            disabled={saving}
            label="Ask before sending"
            description="Confirm message before opening WhatsApp"
            onCheckedChange={(next) => {
              setAskBeforeSend(next);
              setSuccess(null);
            }}
          />
        </div>
      </section>

      {/* Live Preview Cards */}
      <section
        aria-label="Live message previews"
        className="flex flex-col gap-sm rounded-card border border-success/40 bg-success-container p-md text-on-success-container shadow-sm"
      >
        <div className="flex items-center gap-xs">
          <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="text-label-lg">Live preview</h2>
        </div>
        <div className="flex flex-col gap-xs">
          <span className="text-label-sm">Thank-you bill message</span>
          <p
            data-testid="thanks-preview"
            className="break-words text-body-md malayalam-text"
          >
            {thanksPreview || "No thank-you message set."}
          </p>
        </div>
        <div className="flex flex-col gap-xs border-t border-success/30 pt-xs">
          <span className="text-label-sm">Reminder message</span>
          <p
            data-testid="remind-preview"
            className="break-words text-body-md malayalam-text"
          >
            {remindPreview || "No reminder message set."}
          </p>
        </div>
        <div className="flex flex-col gap-xs border-t border-success/30 pt-xs">
          <span className="text-label-sm">Order ready message</span>
          <p
            data-testid="ready-preview"
            className="break-words text-body-md malayalam-text"
          >
            {readyPreview || "No order ready message set."}
          </p>
        </div>
        {billFooter.trim() && (
          <p className="break-words border-t border-success/30 pt-xs text-label-md malayalam-text">
            Footer: {billFooter.trim()}
          </p>
        )}
      </section>

      <Button
        type="submit"
        variant="commit"
        size="lg"
        fullWidth
        isLoading={saving}
        loadingText="Saving..."
        leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
      >
        Save settings
      </Button>
    </form>
  );
}

export function WhatsAppSettingsForm({ initialData }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (initialData.error) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <ErrorRetry
          message={initialData.error}
          isRetrying={isPending}
          onRetry={() => startTransition(() => router.refresh())}
        />
      </div>
    );
  }

  return (
    <WhatsAppSettingsFormInner
      key={initialData.storeName}
      initialData={initialData}
    />
  );
}
