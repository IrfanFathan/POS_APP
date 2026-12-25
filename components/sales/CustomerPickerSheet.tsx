"use client";

import { AlertCircle, Check, Search, User, UserPlus } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import {
  Alert,
  BottomSheet,
  Button,
  ErrorRetry,
  TextField,
} from "@/components/ui";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/format";
import type { SellCustomer } from "@/lib/sales/queries";

type Props = {
  isOpen: boolean;
  customers: SellCustomer[];
  selectedCustomerId: string | null;
  onClose: () => void;
  onSelect: (customer: SellCustomer | null) => void;
  onCustomerCreated: (customer: SellCustomer) => void;
};

type CreateCustomerResponse = {
  customer?: SellCustomer;
  error?: string;
};

export function CustomerPickerSheet({
  isOpen,
  customers,
  selectedCustomerId,
  onClose,
  onSelect,
  onCustomerCreated,
}: Props) {
  const searchId = useId();
  const newNameRef = useRef<HTMLInputElement>(null);
  const newPhoneRef = useRef<HTMLInputElement>(null);
  const creatingRef = useRef(false);

  const [query, setQuery] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (cust) =>
        cust.name.toLowerCase().includes(q) || (cust.phone ?? "").includes(q),
    );
  }, [customers, query]);

  function resetCreateForm() {
    setNewName("");
    setNewPhone("");
    setNameError(null);
    setPhoneError(null);
    setCreateError(null);
    setCanRetry(false);
  }

  function handleClose() {
    if (creating) return;
    resetCreateForm();
    setShowCreateForm(false);
    setQuery("");
    onClose();
  }

  async function handleCreateCustomer() {
    if (creatingRef.current) return;

    const trimmedName = newName.trim();
    const trimmedPhone = newPhone.trim();
    setNameError(null);
    setPhoneError(null);
    setCreateError(null);
    setCanRetry(false);

    if (!trimmedName) {
      setNameError("Enter customer name.");
      newNameRef.current?.focus();
      return;
    }

    const normalizedPhone = trimmedPhone
      ? normalizeIndianPhone(trimmedPhone)
      : "";
    if (trimmedPhone && !normalizedPhone) {
      setPhoneError("Enter a valid 10-digit phone number.");
      newPhoneRef.current?.focus();
      return;
    }

    creatingRef.current = true;
    setCreating(true);

    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          phone: normalizedPhone,
        }),
      });
      const body = (await response
        .json()
        .catch(() => ({}))) as CreateCustomerResponse;

      if (!response.ok || !body.customer) {
        setCreateError(body.error ?? "Could not add customer. Try again.");
        setCanRetry(
          response.ok ||
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500,
        );
        return;
      }

      onCustomerCreated(body.customer);
      onSelect(body.customer);
      resetCreateForm();
      setShowCreateForm(false);
      setQuery("");
      onClose();
    } catch {
      setCreateError("Network error. Could not add customer.");
      setCanRetry(true);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={handleClose}
      disableClose={creating}
      title={showCreateForm ? "New customer" : "Select customer"}
      closeOnBackdropClick={!creating}
    >
      {showCreateForm ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreateCustomer();
          }}
          className="flex flex-col gap-md"
        >
          {createError &&
            (canRetry ? (
              <ErrorRetry
                message={createError}
                isRetrying={creating}
                onRetry={() => void handleCreateCustomer()}
              />
            ) : (
              <Alert variant="danger">{createError}</Alert>
            ))}

          <TextField
            ref={newNameRef}
            label="Customer name"
            name="customerName"
            placeholder="e.g. Rahim Hotel"
            value={newName}
            error={nameError ?? undefined}
            onChange={(event) => {
              setNewName(event.target.value);
              if (nameError) setNameError(null);
            }}
            maxLength={80}
            autoComplete="name"
            required
            disabled={creating}
          />

          <TextField
            ref={newPhoneRef}
            label="Phone number (optional)"
            name="customerPhone"
            type="tel"
            inputMode="tel"
            placeholder="e.g. 98470 12345"
            value={newPhone}
            error={phoneError ?? undefined}
            onChange={(event) => {
              setNewPhone(event.target.value);
              if (phoneError) setPhoneError(null);
            }}
            maxLength={24}
            autoComplete="tel"
            hint="Used for WhatsApp bill and balance reminders."
            disabled={creating}
          />

          <div className="grid w-full grid-cols-1 gap-sm min-[400px]:grid-cols-2">
            <Button
              type="button"
              variant="outlined"
              disabled={creating}
              onClick={() => {
                resetCreateForm();
                setShowCreateForm(false);
              }}
            >
              Back
            </Button>
            <Button
              type="submit"
              variant="commit"
              isLoading={creating}
              loadingText="Saving..."
            >
              Save &amp; select
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center gap-sm">
            <div className="relative min-w-[160px] flex-1">
              <label htmlFor={searchId} className="sr-only">
                Search customer by name or phone
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
                aria-hidden="true"
              />
              <input
                id={searchId}
                type="search"
                inputMode="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name / phone"
                className="min-h-touch-min w-full rounded-full border border-outline-variant bg-surface py-sm pl-9 pr-sm text-body-md text-on-surface shadow-sm transition-shadow placeholder:text-on-surface-variant focus:border-on-surface focus:shadow-card-float"
              />
            </div>
            <Button
              type="button"
              variant="outlined-primary"
              leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setShowCreateForm(true)}
            >
              New customer
            </Button>
          </div>

          <p aria-live="polite" className="sr-only">
            {filtered.length}{" "}
            {filtered.length === 1 ? "customer" : "customers"} found
          </p>

          <ul className="flex flex-col gap-sm">
            <li>
              <button
                type="button"
                aria-pressed={selectedCustomerId === null}
                onClick={() => {
                  onSelect(null);
                  handleClose();
                }}
                className={cn(
                  "flex min-h-[56px] w-full items-center justify-between gap-sm rounded-card border p-md text-left shadow-sm transition-colors duration-state-change",
                  selectedCustomerId === null
                    ? "border-primary bg-primary-container/30 text-on-surface"
                    : "border-hairline-soft bg-surface text-on-surface hover:bg-surface-container-low",
                )}
              >
                <span className="flex items-center gap-sm text-title-md">
                  <User className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span>Walk-in</span>
                </span>
                {selectedCustomerId === null && (
                  <Check className="h-5 w-5 text-primary" aria-hidden="true" />
                )}
              </button>
            </li>

            {query.trim() !== "" && filtered.length === 0 ? (
              <li className="rounded-card border border-outline-variant bg-surface-container-low p-md text-center text-body-md text-on-surface-variant">
                No matching customers
              </li>
            ) : (
              filtered.map((customer) => {
                const selected = selectedCustomerId === customer.id;
                return (
                  <li key={customer.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        onSelect(customer);
                        handleClose();
                      }}
                      className={cn(
                        "flex min-h-[60px] w-full items-center justify-between gap-sm rounded-card border p-md text-left shadow-sm transition-colors duration-state-change",
                        selected
                          ? "border-primary bg-primary-container/30 text-on-surface"
                          : "border-hairline-soft bg-surface text-on-surface hover:bg-surface-container-low",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-title-md text-on-surface malayalam-text">
                          {customer.name}
                        </p>
                        <p className="text-label-sm text-on-surface-variant tabular-nums">
                          {customer.phone ? `+91 ${customer.phone}` : "No phone"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-sm">
                        {customer.balancePaise > 0 && (
                          <span className="inline-flex items-center gap-xs rounded-chip bg-danger-container px-sm py-0.5 text-label-sm text-on-danger-container tabular-nums">
                            <AlertCircle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{formatPaise(customer.balancePaise)} due</span>
                          </span>
                        )}
                        {customer.balancePaise < 0 && (
                          <span className="inline-flex items-center rounded-chip bg-success-container px-sm py-0.5 text-label-sm text-on-success-container tabular-nums">
                            {formatPaise(Math.abs(customer.balancePaise))} adv
                          </span>
                        )}
                        {selected && (
                          <Check
                            className="h-5 w-5 text-primary"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </BottomSheet>
  );
}
