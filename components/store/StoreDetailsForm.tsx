"use client";

import { AlertCircle, Check, ChevronRight, MessageCircle, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Button, ErrorRetry, TextField } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { StoreDetails } from "@/lib/store/queries";
import { isValidStorePhone } from "@/lib/store/validation";

type Props = {
  initialStore: StoreDetails;
};

type SaveStoreResponse = {
  store?: StoreDetails;
  error?: string;
};

function getStoreSignature(store: StoreDetails): string {
  return JSON.stringify([
    store.id,
    store.name,
    store.address,
    store.phone,
    store.billFooter,
  ]);
}

export function StoreDetailsForm({ initialStore }: Props) {
  const router = useRouter();
  const addressId = useId();
  const addressErrorId = `${addressId}-error`;
  const savingRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const footerInputRef = useRef<HTMLInputElement>(null);
  const saveAlertRef = useRef<HTMLDivElement>(null);

  const initialSignature = getStoreSignature(initialStore);
  const [savedOverride, setSavedOverride] = useState<{
    forSignature: string;
    store: StoreDetails;
  } | null>(null);

  const store = useMemo<StoreDetails>(() => {
    if (savedOverride && savedOverride.forSignature === initialSignature) {
      return savedOverride.store;
    }
    return initialStore;
  }, [initialStore, initialSignature, savedOverride]);

  const [name, setName] = useState(initialStore.name);
  const [address, setAddress] = useState(initialStore.address);
  const [phone, setPhone] = useState(initialStore.phone);
  const [billFooter, setBillFooter] = useState(initialStore.billFooter);

  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [footerError, setFooterError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const hasChanges =
    name.trim() !== store.name ||
    address.trim() !== store.address ||
    phone.trim() !== store.phone ||
    billFooter.trim() !== store.billFooter;

  useEffect(() => {
    if (saveMessage) {
      saveAlertRef.current?.focus();
    }
  }, [saveMessage]);

  function clearErrors() {
    setNameError(null);
    setAddressError(null);
    setPhoneError(null);
    setFooterError(null);
    setSaveError(null);
    setCanRetry(false);
  }

  function clearServerAndStatusMessages() {
    if (saveMessage) setSaveMessage(null);
    if (saveError) setSaveError(null);
    if (canRetry) setCanRetry(false);
  }

  async function handleSubmit() {
    if (savingRef.current) return;

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedPhone = phone.trim();
    const trimmedFooter = billFooter.trim();

    clearErrors();
    setSaveMessage(null);

    if (!trimmedName) {
      setNameError("Enter store name.");
      nameInputRef.current?.focus();
      return;
    }
    if (trimmedName.length > 100) {
      setNameError("Store name is too long.");
      nameInputRef.current?.focus();
      return;
    }
    if (trimmedAddress.length > 240) {
      setAddressError("Address is too long (max 240 characters).");
      addressInputRef.current?.focus();
      return;
    }
    if (trimmedPhone.length > 24) {
      setPhoneError("Phone number is too long.");
      phoneInputRef.current?.focus();
      return;
    }
    if (trimmedPhone && !isValidStorePhone(trimmedPhone)) {
      setPhoneError("Enter a valid phone number (10 to 15 digits).");
      phoneInputRef.current?.focus();
      return;
    }
    if (trimmedFooter.length > 160) {
      setFooterError("Bill footer note is too long (max 160 characters).");
      footerInputRef.current?.focus();
      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      const response = await fetch("/api/store", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          address: trimmedAddress,
          phone: trimmedPhone,
          billFooter: trimmedFooter,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as SaveStoreResponse;
      if (!response.ok || !body.store) {
        setSaveError(body.error ?? "Could not save store details. Try again.");
        setCanRetry(response.ok || response.status >= 500);
        return;
      }

      setSavedOverride({
        forSignature: initialSignature,
        store: body.store,
      });
      setName(body.store.name);
      setAddress(body.store.address);
      setPhone(body.store.phone);
      setBillFooter(body.store.billFooter);
      setSaveMessage("Store details saved.");
      router.refresh();
    } catch {
      setSaveError("Network error. Could not save store details.");
      setCanRetry(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
      className="mx-auto flex w-full max-w-2xl flex-col gap-md"
    >
      {/* Shop Logo placeholder — logo upload is planned for a future update */}
      <section className="flex flex-wrap items-center gap-md rounded-card border border-outline-variant bg-surface p-md">
        <div
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-primary text-on-primary"
        >
          <Store className="h-7 w-7" />
        </div>
        <div className="flex min-w-[160px] flex-1 flex-col gap-xs">
          <h2 className="text-title-md text-on-surface malayalam-text">
            {store.name}
          </h2>
          <p className="text-body-md text-on-surface-variant">
            Shop logo upload is coming in a future update. Your store details
            below appear on bills.
          </p>
        </div>
      </section>

      {saveMessage && (
        <div
          ref={saveAlertRef}
          tabIndex={-1}
          className="scroll-mt-20 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Alert variant="success">{saveMessage}</Alert>
        </div>
      )}

      {saveError &&
        (canRetry ? (
          <ErrorRetry
            message={saveError}
            isRetrying={saving}
            onRetry={() => void handleSubmit()}
          />
        ) : (
          <Alert variant="danger">{saveError}</Alert>
        ))}

      <section className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-md">
        <TextField
          ref={nameInputRef}
          label="Store name"
          name="storeName"
          value={name}
          error={nameError ?? undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (nameError) setNameError(null);
            clearServerAndStatusMessages();
          }}
          disabled={saving}
        />

        <div className="flex flex-col gap-xs">
          <label htmlFor={addressId} className="text-label-lg text-on-surface">
            Address
          </label>
          <textarea
            ref={addressInputRef}
            id={addressId}
            name="storeAddress"
            rows={2}
            value={address}
            aria-invalid={addressError ? true : undefined}
            aria-describedby={addressError ? addressErrorId : undefined}
            onChange={(event) => {
              setAddress(event.target.value);
              if (addressError) setAddressError(null);
              clearServerAndStatusMessages();
            }}
            disabled={saving}
            placeholder="Street, town, district"
            className={cn(
              "min-h-[80px] w-full rounded-button border px-md py-sm text-body-lg text-on-surface placeholder:text-on-surface-variant disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant",
              addressError
                ? "border-danger bg-surface"
                : "border-outline bg-surface focus:border-primary",
            )}
          />
          {addressError && (
            <p
              id={addressErrorId}
              role="alert"
              className="inline-flex items-center gap-xs text-label-md text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{addressError}</span>
            </p>
          )}
        </div>

        <TextField
          ref={phoneInputRef}
          label="Phone"
          name="storePhone"
          type="tel"
          inputMode="tel"
          placeholder="e.g. 0495 272 4455"
          value={phone}
          error={phoneError ?? undefined}
          onChange={(event) => {
            setPhone(event.target.value);
            if (phoneError) setPhoneError(null);
            clearServerAndStatusMessages();
          }}
          disabled={saving}
          className="tabular-nums"
        />

        <TextField
          ref={footerInputRef}
          label="Bill footer note"
          name="billFooter"
          placeholder="Thank you for your business!"
          hint="Shown at the bottom of bills and WhatsApp receipts."
          value={billFooter}
          error={footerError ?? undefined}
          onChange={(event) => {
            setBillFooter(event.target.value);
            if (footerError) setFooterError(null);
            clearServerAndStatusMessages();
          }}
          disabled={saving}
        />
      </section>

      <Link
        href="/more/whatsapp"
        className="flex min-h-touch-min items-center justify-between gap-sm rounded-card border border-outline-variant bg-surface px-md py-sm text-primary hover:bg-surface-container"
      >
        <span className="flex min-w-0 items-center gap-sm">
          <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex min-w-0 flex-col">
            <span className="text-title-md text-on-surface">
              WhatsApp &amp; bill settings
            </span>
            <span className="text-body-md text-on-surface-variant">
              Customize message templates and bill footer note
            </span>
          </span>
        </span>
        <ChevronRight
          className="h-5 w-5 shrink-0 text-on-surface-variant"
          aria-hidden="true"
        />
      </Link>

      <Button
        type="submit"
        variant="commit"
        size="lg"
        fullWidth
        disabled={!hasChanges}
        isLoading={saving}
        loadingText="Saving..."
        disabledHint={
          !hasChanges && !saving ? "Make a change to save" : undefined
        }
        leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
      >
        Save
      </Button>
    </form>
  );
}
