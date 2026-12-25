"use client";

import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  BrandMark,
  Button,
  ErrorRetry,
  NumberPad,
  TextField,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { normalizeIndianPhone } from "@/lib/auth/phone";

type LoginErrorState =
  | { kind: "none" }
  | { kind: "wrong-pin"; message: string }
  | { kind: "inactive"; message: string }
  | { kind: "network"; message: string };

const PIN_SLOTS = [0, 1, 2, 3] as const;

function PinIndicator({
  length,
  errorMessage,
}: {
  length: number;
  errorMessage?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-xs rounded-card border border-hairline-soft bg-surface-container-low px-md py-xs">
      <span className="text-label-md text-on-surface-variant">
        Enter 4-digit PIN
      </span>

      <div
        role="group"
        aria-label="4-digit PIN dots"
        className="flex items-center gap-lg py-0.5 sm:py-xs"
      >
        {PIN_SLOTS.map((slot) => (
          <span
            key={slot}
            aria-hidden="true"
            className={cn(
              "h-4 w-4 rounded-full border-2 transition-colors duration-state-change ease-state-change",
              slot < length
                ? "border-primary bg-primary"
                : "border-outline bg-surface",
            )}
          />
        ))}
      </div>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {`${length} of 4 PIN digits entered`}
      </p>

      {errorMessage && (
        <p
          role="alert"
          className="inline-flex items-center gap-xs text-label-md text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);
  const [pin, setPin] = useState("");
  const [errorState, setErrorState] = useState<LoginErrorState>({ kind: "none" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleDigit(digit: string): void {
    if (submittingRef.current) return;
    setErrorState({ kind: "none" });
    setPin((prev) => (prev.length < 4 ? `${prev}${digit}` : prev));
  }

  function handleBackspace(): void {
    if (submittingRef.current) return;
    setErrorState({ kind: "none" });
    setPin((prev) => prev.slice(0, -1));
  }

  function handleClear(): void {
    if (submittingRef.current) return;
    setErrorState({ kind: "none" });
    setPin("");
  }

  async function submitLogin(): Promise<void> {
    if (submittingRef.current) return;

    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setPhoneError("Enter a valid 10-digit mobile number");
      return;
    }
    setPhoneError(undefined);

    if (pin.length !== 4) {
      setErrorState({ kind: "wrong-pin", message: "Enter your 4-digit PIN" });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorState({ kind: "none" });

    try {
      const response = await fetch("/api/auth/pin-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: normalized, pin }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        if (payload.code === "INACTIVE" || response.status === 403) {
          setErrorState({
            kind: "inactive",
            message: payload.error ?? "Your account is turned off. Ask the owner",
          });
          setPin("");
          return;
        }

        if (response.status >= 500) {
          setErrorState({
            kind: "network",
            message: payload.error ?? "Cannot reach server. Check your internet.",
          });
          return;
        }

        setErrorState({
          kind: "wrong-pin",
          message: payload.error ?? "Wrong phone or PIN.",
        });
        setPin("");
        return;
      }

      router.push(payload.redirectTo ?? "/sell");
      router.refresh();
    } catch {
      setErrorState({
        kind: "network",
        message: "Cannot reach server. Check your internet.",
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submitLogin();
  }

  return (
    <div className="min-h-dvh w-full bg-surface sm:bg-surface-container-low">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between gap-xs px-lg pt-sm safe-bottom-bar sm:justify-center sm:gap-lg sm:py-xl">
        <header className="flex flex-col items-center gap-xs text-center">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-card bg-primary text-on-primary shadow-card-float"
            aria-hidden="true"
          >
            <BrandMark variant="mono" className="h-9 w-9" />
          </div>
          <h1 className="text-headline-lg text-on-surface">Chicken Shop POS</h1>
          <p className="text-body-md text-on-surface-variant">
            Sign in with your phone and 4-digit PIN
          </p>
        </header>

        <main className="my-0 flex flex-col gap-sm rounded-lg sm:border sm:border-outline-variant sm:bg-surface sm:p-lg sm:shadow-card-float">
          {errorState.kind === "network" && (
            <ErrorRetry
              message={errorState.message}
              onRetry={() => void submitLogin()}
              isRetrying={isSubmitting}
            />
          )}

          {errorState.kind === "inactive" && (
            <Alert variant="danger" title="Account turned off">
              {errorState.message}
            </Alert>
          )}

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-sm sm:gap-md">
            <TextField
              name="phone"
              label="Phone number"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="10-digit mobile number"
              leftAdornment={<span className="text-title-md">+91</span>}
              value={phone}
              disabled={isSubmitting}
              error={phoneError}
              onChange={(event) => {
                setPhone(event.target.value);
                if (phoneError) setPhoneError(undefined);
                if (errorState.kind !== "none") setErrorState({ kind: "none" });
              }}
            />

            <PinIndicator
              length={pin.length}
              errorMessage={
                errorState.kind === "wrong-pin" ? errorState.message : undefined
              }
            />

            <NumberPad
              label="PIN keypad"
              leftKey="clear"
              compact
              disabled={isSubmitting}
              onDigit={handleDigit}
              onClear={handleClear}
              onBackspace={handleBackspace}
              className="[@media(max-height:700px)]:[&_button]:min-h-[52px]"
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              loadingText="Signing in..."
            >
              Login
            </Button>
          </form>
        </main>

        <footer className="flex flex-col items-center gap-0 text-center sm:gap-xs">
          <p className="text-label-md text-on-surface-variant">
            Forgot PIN? Ask the owner
          </p>
          <Link
            href="/signup"
            className="inline-flex min-h-touch-min items-center px-md text-body-md font-medium text-primary-active underline hover:text-primary"
          >
            New store? Set up owner account
          </Link>
        </footer>
      </div>
    </div>
  );
}
