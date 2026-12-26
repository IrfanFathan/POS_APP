"use client";

import { AlertCircle, Check, ChevronRight, MessageCircle, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { QuickOptionListEditor } from "@/components/catalog/QuickOptionsEditor";
import { Alert, Button, ErrorRetry, SegmentedControl, TextField } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { PricingBasis } from "@/lib/format";
import type { StoreDetails } from "@/lib/store/queries";
import {
  isValidStorePhone,
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
  STORE_TIMEZONES,
} from "@/lib/store/validation";

type Props = {
  initialStore: StoreDetails;
};

type SaveStoreResponse = {
  store?: StoreDetails;
  error?: string;
};

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function getStoreSignature(store: StoreDetails): string {
  return JSON.stringify([
    store.id,
    store.name,
    store.address,
    store.phone,
    store.billFooter,
    store.timezone,
    store.defaultPricingBasis,
    store.orderWarnMinutes,
    store.orderUrgentMinutes,
    store.quickWeightsG,
    store.quickAmountsPaise,
    store.quickCounts,
  ]);
}

export function StoreDetailsForm({ initialStore }: Props) {
  const router = useRouter();
  const addressId = useId();
  const addressErrorId = `${addressId}-error`;
  const timezoneId = useId();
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
  const [timezone, setTimezone] = useState(initialStore.timezone);
  const [defaultPricingBasis, setDefaultPricingBasis] = useState<PricingBasis>(
    initialStore.defaultPricingBasis,
  );
  const [warnMinutesInput, setWarnMinutesInput] = useState(
    String(initialStore.orderWarnMinutes),
  );
  const [urgentMinutesInput, setUrgentMinutesInput] = useState(
    String(initialStore.orderUrgentMinutes),
  );
  const [quickWeightsG, setQuickWeightsG] = useState<number[]>(
    () =>
      initialStore.quickWeightsG ?? [...STORE_DEFAULT_QUICK_WEIGHTS_G],
  );
  const [quickAmountsPaise, setQuickAmountsPaise] = useState<number[]>(
    () =>
      initialStore.quickAmountsPaise ?? [...STORE_DEFAULT_QUICK_AMOUNTS_PAISE],
  );
  const [quickCounts, setQuickCounts] = useState<number[]>(
    () => initialStore.quickCounts ?? [...STORE_DEFAULT_QUICK_COUNTS],
  );

  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [footerError, setFooterError] = useState<string | null>(null);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const parsedWarn = Number.parseInt(warnMinutesInput, 10);
  const parsedUrgent = Number.parseInt(urgentMinutesInput, 10);

  const hasChanges =
    name.trim() !== store.name ||
    address.trim() !== store.address ||
    phone.trim() !== store.phone ||
    billFooter.trim() !== store.billFooter ||
    timezone !== store.timezone ||
    defaultPricingBasis !== store.defaultPricingBasis ||
    parsedWarn !== store.orderWarnMinutes ||
    parsedUrgent !== store.orderUrgentMinutes ||
    !arraysEqual(
      quickWeightsG,
      store.quickWeightsG ?? [...STORE_DEFAULT_QUICK_WEIGHTS_G],
    ) ||
    !arraysEqual(
      quickAmountsPaise,
      store.quickAmountsPaise ?? [...STORE_DEFAULT_QUICK_AMOUNTS_PAISE],
    ) ||
    !arraysEqual(
      quickCounts,
      store.quickCounts ?? [...STORE_DEFAULT_QUICK_COUNTS],
    );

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
    setThresholdError(null);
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
    if (
      !Number.isInteger(parsedWarn) ||
      parsedWarn < 1 ||
      parsedWarn > 120 ||
      !Number.isInteger(parsedUrgent) ||
      parsedUrgent <= parsedWarn ||
      parsedUrgent > 240
    ) {
      setThresholdError(
        "Amber wait time must be 1–120 min and red urgent time must be higher (up to 240 min).",
      );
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
          timezone,
          defaultPricingBasis,
          orderWarnMinutes: parsedWarn,
          orderUrgentMinutes: parsedUrgent,
          quickWeightsG,
          quickAmountsPaise,
          quickCounts,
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
      setTimezone(body.store.timezone);
      setDefaultPricingBasis(body.store.defaultPricingBasis);
      setWarnMinutesInput(String(body.store.orderWarnMinutes));
      setUrgentMinutesInput(String(body.store.orderUrgentMinutes));
      if (Array.isArray(body.store.quickWeightsG)) {
        setQuickWeightsG(body.store.quickWeightsG);
      }
      if (Array.isArray(body.store.quickAmountsPaise)) {
        setQuickAmountsPaise(body.store.quickAmountsPaise);
      }
      if (Array.isArray(body.store.quickCounts)) {
        setQuickCounts(body.store.quickCounts);
      }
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
      <section className="flex flex-wrap items-center gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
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
              "min-h-[80px] w-full rounded-button border px-md py-sm text-body-lg text-on-surface malayalam-text placeholder:text-on-surface-variant transition-colors duration-state-change disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant",
              addressError
                ? "border-danger bg-surface"
                : "border-outline bg-surface focus:border-on-surface",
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

      <section className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-md">
        <h2 className="text-title-md text-on-surface">
          Open orders &amp; queue settings
        </h2>

        <div className="flex flex-col gap-xs">
          <label htmlFor={timezoneId} className="text-label-lg text-on-surface">
            Store time zone (token reset at midnight)
          </label>
          <select
            id={timezoneId}
            value={timezone}
            disabled={saving}
            onChange={(event) => {
              setTimezone(event.target.value);
              clearServerAndStatusMessages();
            }}
            className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-md py-sm text-body-lg text-on-surface transition-colors duration-state-change focus:border-on-surface"
          >
            {STORE_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-xs">
          <span className="text-label-lg text-on-surface">
            Default order weight pricing rule
          </span>
          <SegmentedControl
            label="Default order weight pricing rule"
            value={defaultPricingBasis}
            onChange={(next) => {
              setDefaultPricingBasis(next);
              clearServerAndStatusMessages();
            }}
            options={[
              { value: "final_weight", label: "Final weight", disabled: saving },
              { value: "live_weight", label: "Live weight", disabled: saving },
            ]}
          />
          <p className="text-label-sm text-on-surface-variant">
            Final weight bills on dressed meat weight; live weight bills on the
            initial live bird weight. Individual products can override this.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-sm">
          <TextField
            label="Slow warning (min)"
            name="orderWarnMinutes"
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            value={warnMinutesInput}
            onChange={(event) => {
              setWarnMinutesInput(event.target.value.replace(/\D/g, ""));
              if (thresholdError) setThresholdError(null);
              clearServerAndStatusMessages();
            }}
            disabled={saving}
          />
          <TextField
            label="Urgent alert (min)"
            name="orderUrgentMinutes"
            type="number"
            inputMode="numeric"
            min={2}
            max={240}
            value={urgentMinutesInput}
            onChange={(event) => {
              setUrgentMinutesInput(event.target.value.replace(/\D/g, ""));
              if (thresholdError) setThresholdError(null);
              clearServerAndStatusMessages();
            }}
            disabled={saving}
          />
        </div>
        {thresholdError && (
          <p role="alert" className="text-label-md text-danger">
            {thresholdError}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-md text-on-surface">
            Default quick options
          </h2>
          <p className="text-body-md text-on-surface-variant">
            Shown on the Sale keypad for all products unless a product uses its
            own custom list.
          </p>
        </div>

        <QuickOptionListEditor
          kind="weight"
          title="Quick weights (kg products)"
          values={quickWeightsG}
          allowEmpty={false}
          disabled={saving}
          onChange={(next) => {
            setQuickWeightsG(next);
            clearServerAndStatusMessages();
          }}
        />

        <QuickOptionListEditor
          kind="amount"
          title="Quick amounts (kg products)"
          values={quickAmountsPaise}
          allowEmpty={false}
          disabled={saving}
          onChange={(next) => {
            setQuickAmountsPaise(next);
            clearServerAndStatusMessages();
          }}
        />

        <QuickOptionListEditor
          kind="count"
          title="Quick counts (piece & pack products)"
          values={quickCounts}
          allowEmpty={false}
          disabled={saving}
          onChange={(next) => {
            setQuickCounts(next);
            clearServerAndStatusMessages();
          }}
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
