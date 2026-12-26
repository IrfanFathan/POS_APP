"use client";

import { KeyRound } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { RoleBadge } from "@/components/staff/RoleBadge";
import {
  Alert,
  BottomSheet,
  Button,
  ErrorRetry,
  TextField,
} from "@/components/ui";
import type { ActiveStaff } from "@/lib/auth/permissions";
import { getStaffInitials } from "@/lib/auth/staff-validation";

type Props = {
  staff: Pick<ActiveStaff, "name" | "phone" | "role" | "storeName">;
};

type ChangePinResponse = {
  ok?: boolean;
  error?: string;
  code?: string;
};

type FocusTarget = "current" | "new" | "confirm" | null;

export function ProfileClient({ staff }: Props) {
  const formId = useId();
  const submittingRef = useRef(false);
  const currentPinRef = useRef<HTMLInputElement>(null);
  const newPinRef = useRef<HTMLInputElement>(null);
  const confirmPinRef = useRef<HTMLInputElement>(null);
  const successAlertRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<FocusTarget>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [currentPinError, setCurrentPinError] = useState<string | null>(null);
  const [newPinError, setNewPinError] = useState<string | null>(null);
  const [confirmPinError, setConfirmPinError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Move focus after submitting clears so disabled inputs are re-enabled before .focus()
  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!submitting && target) {
      const refMap = {
        current: currentPinRef,
        new: newPinRef,
        confirm: confirmPinRef,
      };
      refMap[target].current?.focus();
      pendingFocusRef.current = null;
    }
  }, [submitting, currentPinError, newPinError, confirmPinError]);

  useEffect(() => {
    if (successMessage) {
      successAlertRef.current?.focus();
    }
  }, [successMessage]);

  function clearSheetErrors() {
    setCurrentPinError(null);
    setNewPinError(null);
    setConfirmPinError(null);
    setServerError(null);
    setCanRetry(false);
  }

  function resetPinFields() {
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    pendingFocusRef.current = null;
    clearSheetErrors();
  }

  function clearServerError() {
    if (serverError) setServerError(null);
    if (canRetry) setCanRetry(false);
  }

  function handleOpenSheet() {
    resetPinFields();
    setSuccessMessage(null);
    setSheetOpen(true);
  }

  function handleCloseSheet() {
    if (submitting) return;
    resetPinFields();
    setSheetOpen(false);
  }

  async function handleChangePinSubmit() {
    if (submittingRef.current) return;

    clearSheetErrors();

    if (!/^[0-9]{4}$/.test(currentPin)) {
      pendingFocusRef.current = "current";
      setCurrentPinError("Enter your current 4-digit PIN.");
      return;
    }
    if (!/^[0-9]{4}$/.test(newPin)) {
      pendingFocusRef.current = "new";
      setNewPinError("Enter a new 4-digit PIN.");
      return;
    }
    if (currentPin === newPin) {
      pendingFocusRef.current = "new";
      setNewPinError("Choose a different PIN from your current PIN.");
      return;
    }
    if (confirmPin !== newPin) {
      pendingFocusRef.current = "confirm";
      setConfirmPinError("New PINs do not match.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/change-pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          currentPin,
          newPin,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as ChangePinResponse;

      if (!response.ok || !body.ok) {
        const message = body.error ?? "Could not update PIN. Try again.";
        if (response.status === 401 && body.code === "INVALID_CURRENT_PIN") {
          pendingFocusRef.current = "current";
          setCurrentPinError(message);
        } else {
          setServerError(message);
          setCanRetry(response.ok || response.status >= 500);
        }
        return;
      }

      resetPinFields();
      setSheetOpen(false);
      setSuccessMessage("PIN updated.");
    } catch {
      setServerError("Network error. Could not update PIN.");
      setCanRetry(true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col justify-between gap-lg">
      <div className="flex flex-col gap-md">
        <section className="flex flex-wrap items-center gap-md rounded-card border border-hairline-soft bg-surface p-lg shadow-sm">
          <span
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-headline-md font-bold text-on-primary"
          >
            {getStaffInitials(staff.name)}
          </span>
          <div className="flex min-w-[160px] flex-1 flex-col gap-xs">
            <h2 className="text-headline-md text-on-surface malayalam-text">
              {staff.name}
            </h2>
            <div className="flex flex-wrap items-center gap-sm">
              <RoleBadge role={staff.role} />
              <span className="text-body-md text-on-surface-variant tabular-nums">
                +91 {staff.phone}
              </span>
            </div>
            <p className="text-body-md text-on-surface-variant malayalam-text">
              {staff.storeName}
            </p>
          </div>
        </section>

        {successMessage && (
          <div
            ref={successAlertRef}
            tabIndex={-1}
            className="scroll-mt-20 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Alert variant="success">{successMessage}</Alert>
          </div>
        )}

        <Button
          type="button"
          variant="outlined"
          size="lg"
          fullWidth
          leftIcon={<KeyRound className="h-5 w-5 text-primary" aria-hidden="true" />}
          onClick={handleOpenSheet}
        >
          Change PIN
        </Button>
      </div>

      <LogoutButton />

      <BottomSheet
        isOpen={sheetOpen}
        onClose={handleCloseSheet}
        title="Change PIN"
        subtitle="Use a 4-digit PIN you can remember"
        closeOnBackdropClick={!submitting}
        footer={
          <Button
            type="submit"
            form={formId}
            variant="commit"
            size="lg"
            fullWidth
            isLoading={submitting}
            loadingText="Saving PIN..."
          >
            Save PIN
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void handleChangePinSubmit();
          }}
          className="flex flex-col gap-md"
        >
          {serverError &&
            (canRetry ? (
              <ErrorRetry
                message={serverError}
                isRetrying={submitting}
                onRetry={() => void handleChangePinSubmit()}
              />
            ) : (
              <Alert variant="danger">{serverError}</Alert>
            ))}

          <TextField
            ref={currentPinRef}
            label="Current PIN"
            name="currentPin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="••••"
            value={currentPin}
            error={currentPinError ?? undefined}
            onChange={(event) => {
              setCurrentPin(event.target.value.replace(/\D/g, "").slice(0, 4));
              if (currentPinError) setCurrentPinError(null);
              clearServerError();
            }}
            disabled={submitting}
            className="font-semibold tracking-widest tabular-nums"
          />

          <TextField
            ref={newPinRef}
            label="New 4-digit PIN"
            name="newPin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={4}
            placeholder="••••"
            value={newPin}
            error={newPinError ?? undefined}
            onChange={(event) => {
              setNewPin(event.target.value.replace(/\D/g, "").slice(0, 4));
              if (newPinError) setNewPinError(null);
              clearServerError();
            }}
            disabled={submitting}
            className="font-semibold tracking-widest tabular-nums"
          />

          <TextField
            ref={confirmPinRef}
            label="Confirm new PIN"
            name="confirmNewPin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={4}
            placeholder="••••"
            value={confirmPin}
            error={confirmPinError ?? undefined}
            onChange={(event) => {
              setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4));
              if (confirmPinError) setConfirmPinError(null);
              clearServerError();
            }}
            disabled={submitting}
            className="font-semibold tracking-widest tabular-nums"
          />
        </form>
      </BottomSheet>
    </div>
  );
}
