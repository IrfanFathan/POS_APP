"use client";

import { useId, useRef, useState } from "react";
import { Alert, BottomSheet, Button, TextField } from "@/components/ui";
import {
  formatDisplayPhone,
  updateCustomerSchema,
} from "@/lib/customers/validation";

export type SavedCustomerRecord = {
  id: string;
  name: string;
  phone: string | null;
  notes: string;
};

type Props = {
  isOpen: boolean;
  mode: "create" | "edit";
  initialCustomer?: SavedCustomerRecord | null;
  onClose: () => void;
  onSaved: (customer: SavedCustomerRecord) => void;
};

type FormProps = {
  mode: "create" | "edit";
  initialCustomer: SavedCustomerRecord | null;
  nameRef: React.RefObject<HTMLInputElement | null>;
  formId: string;
  saving: boolean;
  onSavingChange: (value: boolean) => void;
  onSaved: (customer: SavedCustomerRecord) => void;
};

function CustomerFormFields({
  mode,
  initialCustomer,
  nameRef,
  formId,
  saving,
  onSavingChange,
  onSaved,
}: FormProps) {
  const nameId = useId();
  const phoneId = useId();
  const notesId = useId();
  const notesErrorId = useId();
  const submittingRef = useRef(false);

  const [name, setName] = useState(
    mode === "edit" && initialCustomer ? initialCustomer.name : "",
  );
  const [phone, setPhone] = useState(
    mode === "edit" && initialCustomer?.phone
      ? (formatDisplayPhone(initialCustomer.phone) ?? initialCustomer.phone)
      : "",
  );
  const [notes, setNotes] = useState(
    mode === "edit" && initialCustomer ? initialCustomer.notes : "",
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    phone?: string;
    notes?: string;
  }>({});

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;

    const parsed = updateCustomerSchema.safeParse({
      name,
      phone,
      notes,
    });
    if (!parsed.success) {
      const nextFieldErrors: { name?: string; phone?: string; notes?: string } =
        {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" && !nextFieldErrors.name) {
          nextFieldErrors.name = issue.message;
        } else if (key === "phone" && !nextFieldErrors.phone) {
          nextFieldErrors.phone = issue.message;
        } else if (key === "notes" && !nextFieldErrors.notes) {
          nextFieldErrors.notes = issue.message;
        }
      }
      setFieldErrors(nextFieldErrors);
      setFormError(parsed.error.issues[0]?.message ?? "Check customer details.");
      return;
    }

    submittingRef.current = true;
    onSavingChange(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const endpoint =
        mode === "edit" && initialCustomer
          ? `/api/customers/${initialCustomer.id}`
          : "/api/customers";
      const method = mode === "edit" ? "PATCH" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          mode === "edit"
            ? {
                name: parsed.data.name,
                phone: parsed.data.phone,
                notes: parsed.data.notes,
              }
            : {
                name: parsed.data.name,
                phone: parsed.data.phone,
              },
        ),
      });

      const payload = (await response.json().catch(() => null)) as {
        customer?: {
          id: string;
          name: string;
          phone: string | null;
          notes?: string;
        };
        error?: string;
      } | null;

      if (!response.ok || !payload?.customer) {
        setFormError(
          payload?.error ?? "Could not save customer. Check your connection.",
        );
        return;
      }

      onSaved({
        id: payload.customer.id,
        name: payload.customer.name,
        phone: payload.customer.phone,
        notes: payload.customer.notes ?? "",
      });
    } catch {
      setFormError(
        "Could not save customer. Check your internet and try again.",
      );
    } finally {
      submittingRef.current = false;
      onSavingChange(false);
    }
  }

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-md"
    >
      {formError && <Alert variant="danger">{formError}</Alert>}

      <TextField
        ref={nameRef}
        id={nameId}
        label="Customer name"
        placeholder="e.g. Rahim Hotel"
        value={name}
        error={fieldErrors.name}
        onChange={(e) => {
          setName(e.target.value);
          if (fieldErrors.name) {
            setFieldErrors((prev) => ({ ...prev, name: undefined }));
          }
          if (formError) setFormError(null);
        }}
        maxLength={80}
        autoComplete="name"
        required
        disabled={saving}
      />

      <TextField
        id={phoneId}
        label="Phone number (optional)"
        placeholder="e.g. 98470 12345"
        type="tel"
        inputMode="tel"
        value={phone}
        error={fieldErrors.phone}
        onChange={(e) => {
          setPhone(e.target.value);
          if (fieldErrors.phone) {
            setFieldErrors((prev) => ({ ...prev, phone: undefined }));
          }
          if (formError) setFormError(null);
        }}
        maxLength={24}
        autoComplete="tel"
        hint="Used for WhatsApp bill and balance reminders."
        disabled={saving}
      />

      {mode === "edit" && (
        <div className="flex flex-col gap-xs">
          <label htmlFor={notesId} className="text-label-md text-on-surface">
            Notes (optional)
          </label>
          <textarea
            id={notesId}
            rows={3}
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Morning delivery before 8 AM"
            disabled={saving}
            aria-invalid={fieldErrors.notes ? true : undefined}
            aria-describedby={fieldErrors.notes ? notesErrorId : undefined}
            className="w-full rounded-button border border-outline bg-surface px-md py-sm text-body-md text-on-surface malayalam-text placeholder:text-on-surface-variant transition-colors duration-state-change focus:border-on-surface disabled:border-outline-variant disabled:bg-surface-container-high disabled:text-on-surface-variant"
          />
          {fieldErrors.notes && (
            <p
              id={notesErrorId}
              role="alert"
              className="text-label-md text-danger"
            >
              {fieldErrors.notes}
            </p>
          )}
        </div>
      )}
    </form>
  );
}

export function CustomerFormSheet({
  isOpen,
  mode,
  initialCustomer = null,
  onClose,
  onSaved,
}: Props) {
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  const title = mode === "edit" ? "Edit customer" : "Add customer";
  const submitLabel = mode === "edit" ? "Save changes" : "Add customer";
  const entityKey = `${mode}-${initialCustomer?.id ?? "new"}`;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={title}
      initialFocusRef={nameRef}
      disableClose={saving}
      closeOnBackdropClick={!saving}
      footer={
        <Button
          type="submit"
          form={formId}
          variant={mode === "edit" ? "commit" : "primary"}
          size="lg"
          fullWidth
          isLoading={saving}
          loadingText="Saving..."
        >
          {submitLabel}
        </Button>
      }
    >
      {isOpen && (
        <CustomerFormFields
          key={entityKey}
          mode={mode}
          initialCustomer={initialCustomer}
          nameRef={nameRef}
          formId={formId}
          saving={saving}
          onSavingChange={setSaving}
          onSaved={onSaved}
        />
      )}
    </BottomSheet>
  );
}
