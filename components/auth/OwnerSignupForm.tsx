"use client";

import { ArrowLeft, ArrowRight, CheckCircle2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Alert, Button, ErrorRetry, TextField } from "@/components/ui";
import { normalizeIndianPhone, pinSchema } from "@/lib/auth/phone";

type Step = 1 | 2 | 3;

export function OwnerSignupForm() {
  const submittingRef = useRef(false);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const errorContainerRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);

  const [step, setStep] = useState<Step>(1);
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [storePhoneTouched, setStorePhoneTouched] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    stepHeadingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (apiError) {
      errorContainerRef.current?.focus();
    }
  }, [apiError]);

  function focusFieldByName(name: string): void {
    const target = document.querySelector<HTMLInputElement>(
      `input[name="${name}"]`,
    );
    target?.focus();
  }

  function handleNextStep(): void {
    const errors: Record<string, string> = {};
    if (!ownerName.trim()) errors.ownerName = "Enter owner name";
    if (!normalizeIndianPhone(ownerPhone)) {
      errors.ownerPhone = "Enter a valid 10-digit mobile number";
    }
    if (!pinSchema.safeParse(pin).success) {
      errors.pin = "Enter a 4-digit numeric PIN";
    }
    if (confirmPin !== pin) {
      errors.confirmPin = "PINs do not match";
    }

    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      setFieldErrors(errors);
      focusFieldByName(firstInvalid);
      return;
    }

    setFieldErrors({});
    setApiError(null);
    if (!storePhoneTouched) {
      setStorePhone(ownerPhone);
    }
    setStep(2);
  }

  async function submitSignup(): Promise<void> {
    if (submittingRef.current) return;

    const errors: Record<string, string> = {};
    if (!storeName.trim()) errors.storeName = "Enter store name";
    if (storePhone.trim() && !normalizeIndianPhone(storePhone)) {
      errors.storePhone = "Enter a valid 10-digit store phone number";
    }

    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      setFieldErrors(errors);
      focusFieldByName(firstInvalid);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});
    setApiError(null);

    try {
      const response = await fetch("/api/auth/owner-signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ownerName: ownerName.trim(),
          ownerPhone,
          pin,
          storeName: storeName.trim(),
          address: address.trim(),
          storePhone: storePhone.trim() || ownerPhone,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        if (payload.error) {
          setApiError(payload.error);
        } else if (response.status === 429 || payload.code === "RATE_LIMITED") {
          setApiError("Too many signup attempts. Try again later.");
        } else if (response.status === 409 || payload.code === "PHONE_EXISTS") {
          setApiError("Could not create account with these details. Try logging in.");
        } else if (response.status === 400 || payload.code === "VALIDATION_ERROR") {
          setApiError("Check your owner and store details and try again.");
        } else if (
          response.status === 503 ||
          payload.code === "SERVER_MISCONFIGURED"
        ) {
          setApiError(
            "Server setup is temporarily unavailable. Please try again shortly.",
          );
        } else {
          setApiError("Could not create store. Try again.");
        }
        return;
      }

      setPin("");
      setConfirmPin("");
      setStep(3);
    } catch {
      setApiError("Network error. Check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (step === 1) {
      handleNextStep();
      return;
    }
    if (step === 2) {
      void submitSignup();
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background">
      <header className="sticky top-0 z-20 flex items-center gap-sm border-b border-outline-variant bg-surface px-lg py-xs text-on-surface">
        <Link
          href="/login"
          aria-label="Back to login"
          className="-ml-2 inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-full text-on-surface hover:bg-surface-container-high"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className="text-headline-md leading-tight">Owner &amp; Store Setup</h1>
      </header>

      {step === 3 ? (
        <main className="flex flex-1 flex-col items-center justify-center px-lg py-xl safe-bottom-bar">
          <div className="flex w-full flex-col items-center gap-md rounded-lg border border-outline-variant bg-surface p-lg text-center shadow-card-float">
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full bg-success-container text-success"
              aria-hidden="true"
            >
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-headline-md text-on-surface focus:outline-none"
            >
              Store created!
            </h2>
            <p className="text-body-lg text-on-surface-variant">
              Invite your first staff member so your cashier can start billing.
            </p>
            <Link
              href="/staff"
              className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary hover:bg-primary-active"
            >
              <UserPlus className="h-5 w-5" aria-hidden="true" />
              <span>Invite your first staff member</span>
            </Link>
            <Link
              href="/sell"
              className="inline-flex min-h-touch-min items-center justify-center px-lg text-label-lg text-primary underline"
            >
              Skip for now
            </Link>
          </div>
        </main>
      ) : (
        <main className="flex flex-1 flex-col px-lg py-md safe-bottom-bar">
          {apiError && (
            <div
              ref={errorContainerRef}
              tabIndex={-1}
              className="mb-md focus:outline-none"
            >
              <ErrorRetry
                message={apiError}
                onRetry={() => void submitSignup()}
                isRetrying={isSubmitting}
              />
            </div>
          )}

          <form
            onSubmit={handleFormSubmit}
            noValidate
            className="flex flex-1 flex-col justify-between gap-lg"
          >
            <div className="flex flex-col gap-md">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="text-label-md text-primary focus:outline-none"
                >
                  {step === 1 ? "Step 1 of 2" : "Step 2 of 2"}
                </h2>
                <span className="text-body-md text-on-surface-variant">
                  {step === 1 ? "Owner account" : "Store setup"}
                </span>
              </div>

              <div
                className="h-1.5 w-full overflow-hidden rounded-chip bg-surface-container"
                aria-hidden="true"
              >
                <div
                  className={
                    step === 1
                      ? "h-full w-1/2 rounded-chip bg-primary"
                      : "h-full w-full rounded-chip bg-primary"
                  }
                />
              </div>

              {step === 1 ? (
                <>
                  <TextField
                    name="ownerName"
                    label="Owner name"
                    autoComplete="name"
                    value={ownerName}
                    error={fieldErrors.ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                  />
                  <TextField
                    name="ownerPhone"
                    label="Phone number"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    hint="10-digit mobile number (+91)"
                    leftAdornment={<span className="text-title-md">+91</span>}
                    value={ownerPhone}
                    error={fieldErrors.ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                  />
                  <TextField
                    name="pin"
                    label="4-digit PIN"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="new-password"
                    value={pin}
                    error={fieldErrors.pin}
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                  />
                  <TextField
                    name="confirmPin"
                    label="Confirm 4-digit PIN"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="new-password"
                    value={confirmPin}
                    error={fieldErrors.confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                  />
                </>
              ) : (
                <>
                  <Alert variant="info">
                    Shop logo can be added later from Store details.
                  </Alert>
                  <TextField
                    name="storeName"
                    label="Store name"
                    value={storeName}
                    disabled={isSubmitting}
                    error={fieldErrors.storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                  />
                  <TextField
                    name="address"
                    label="Address"
                    hint="Optional"
                    value={address}
                    disabled={isSubmitting}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  <TextField
                    name="storePhone"
                    label="Store phone"
                    type="tel"
                    inputMode="tel"
                    hint="Optional, 10-digit mobile number (+91)"
                    leftAdornment={<span className="text-title-md">+91</span>}
                    value={storePhone}
                    disabled={isSubmitting}
                    error={fieldErrors.storePhone}
                    onChange={(e) => {
                      setStorePhoneTouched(true);
                      setStorePhone(e.target.value);
                    }}
                  />
                </>
              )}
            </div>

            {step === 1 ? (
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                rightIcon={<ArrowRight className="h-5 w-5" />}
              >
                Next: Store details
              </Button>
            ) : (
              <div className="flex flex-col gap-sm">
                <Button
                  type="submit"
                  variant="commit"
                  size="lg"
                  fullWidth
                  isLoading={isSubmitting}
                  loadingText="Creating store..."
                  leftIcon={<CheckCircle2 className="h-5 w-5" />}
                >
                  Create store
                </Button>
                <Button
                  variant="outlined"
                  disabled={isSubmitting}
                  onClick={() => {
                    setApiError(null);
                    setFieldErrors({});
                    setStep(1);
                  }}
                >
                  Back to owner details
                </Button>
              </div>
            )}
          </form>
        </main>
      )}
    </div>
  );
}
