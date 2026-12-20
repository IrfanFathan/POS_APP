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
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;

    const parsed = updateCustomerSchema.safeParse({
      name,
      phone,
      notes,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check customer details.");
      return;
    }

    onSavingChange(true);
    setError(null);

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
        setError(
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
      setError("Could not save customer. Check your internet and try again.");
    } finally {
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
      {error && <Alert variant="danger">{error}</Alert>}

      <TextField
        ref={nameRef}
        id={nameId}
        label="Customer name"
        placeholder="e.g. Rahim Hotel"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (error) setError(null);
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
        onChange={(e) => {
          setPhone(e.target.value);
          if (error) setError(null);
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
            className="w-full rounded-button border border-outline bg-surface px-md py-sm text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
          />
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
  const formKey = `${mode}-${initialCustomer?.id ?? "new"}-${initialCustomer?.name ?? ""}-${initialCustomer?.phone ?? ""}-${initialCustomer?.notes ?? ""}`;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={title}
      initialFocusRef={nameRef}
      disableClose={saving}
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          size="lg"
          fullWidth
          disabled={saving}
        >
          {saving ? "Saving..." : submitLabel}
        </Button>
      }
    >
      {isOpen && (
        <CustomerFormFields
          key={formKey}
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
