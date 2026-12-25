"use client";

import { RefreshCw, Send } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  Alert,
  BottomSheet,
  Button,
  ErrorRetry,
  SegmentedControl,
  Switch,
  TextField,
} from "@/components/ui";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import {
  generateTemporaryPin,
  getDefaultPermissionsForRole,
  normalizeStaffPermissionsForRole,
  type ManageableStaffRole,
  type StaffPermissionFlags,
} from "@/lib/auth/staff-validation";
import type { StaffMemberSummary } from "@/lib/staff/queries";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onInvited: (staff: StaffMemberSummary) => void;
};

type InviteApiResponse = {
  staff?: Omit<StaffMemberSummary, "todaySalesPaise">;
  error?: string;
  code?: string;
};

export function InviteStaffSheet({ isOpen, onClose, onInvited }: Props) {
  const formId = useId();
  const submittingRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<ManageableStaffRole>("cashier");
  const [pin, setPin] = useState(() => generateTemporaryPin());
  const [permissions, setPermissions] = useState<StaffPermissionFlags>(() =>
    getDefaultPermissionsForRole("cashier"),
  );
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  function clearErrors() {
    setNameError(null);
    setPhoneError(null);
    setPinError(null);
    setSubmitError(null);
    setCanRetry(false);
  }

  function resetForm() {
    setName("");
    setPhone("");
    setRole("cashier");
    setPin(generateTemporaryPin());
    setPermissions(getDefaultPermissionsForRole("cashier"));
    clearErrors();
  }

  function handleClose() {
    if (submitting) return;
    resetForm();
    onClose();
  }

  function handleRoleChange(nextRole: ManageableStaffRole) {
    setRole(nextRole);
    setPermissions(getDefaultPermissionsForRole(nextRole));
  }

  async function submitInvite() {
    if (submittingRef.current) return;

    const trimmedName = name.trim();
    const normalizedPhone = normalizeIndianPhone(phone);
    const trimmedPin = pin.trim();

    clearErrors();

    if (!trimmedName) {
      setNameError("Enter staff name.");
      nameInputRef.current?.focus();
      return;
    }
    if (!normalizedPhone) {
      setPhoneError("Enter a valid 10-digit phone number.");
      phoneInputRef.current?.focus();
      return;
    }
    if (!/^[0-9]{4}$/.test(trimmedPin)) {
      setPinError("Enter a 4-digit temporary PIN.");
      pinInputRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const normalizedPerms = normalizeStaffPermissionsForRole(role, permissions);
      const response = await fetch("/api/staff/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          phone: normalizedPhone,
          role,
          pin: trimmedPin,
          ...normalizedPerms,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as InviteApiResponse;

      if (!response.ok || !body.staff) {
        const message = body.error ?? "Could not invite staff. Try again.";
        if (response.status === 409) {
          setPhoneError(message);
          phoneInputRef.current?.focus();
        } else {
          setSubmitError(message);
          setCanRetry(response.status >= 500);
        }
        return;
      }

      onInvited({
        ...body.staff,
        todaySalesPaise: 0,
      });
      resetForm();
      onClose();
    } catch {
      setSubmitError("Network error. Could not send invite.");
      setCanRetry(true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const normalizedPerms = normalizeStaffPermissionsForRole(role, permissions);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Invite staff"
      subtitle="Give them their phone & 4-digit PIN to sign in"
      closeOnBackdropClick={!submitting}
      footer={
        <Button
          type="submit"
          form={formId}
          variant="commit"
          size="lg"
          fullWidth
          isLoading={submitting}
          loadingText="Sending invite..."
          leftIcon={<Send className="h-5 w-5" aria-hidden="true" />}
        >
          Send invite
        </Button>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submitInvite();
        }}
        className="flex flex-col gap-md"
      >
        {submitError &&
          (canRetry ? (
            <ErrorRetry
              message={submitError}
              onRetry={() => void submitInvite()}
            />
          ) : (
            <Alert variant="danger">{submitError}</Alert>
          ))}

        <TextField
          ref={nameInputRef}
          label="Staff name"
          name="staffName"
          placeholder="e.g. Karthik S"
          autoComplete="name"
          value={name}
          error={nameError ?? undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (nameError) setNameError(null);
          }}
          disabled={submitting}
        />

        <TextField
          ref={phoneInputRef}
          label="Phone number"
          name="staffPhone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98470 00000"
          hint="10-digit Indian mobile number"
          value={phone}
          error={phoneError ?? undefined}
          onChange={(event) => {
            setPhone(event.target.value);
            if (phoneError) setPhoneError(null);
          }}
          disabled={submitting}
        />

        <div className="flex flex-col gap-xs">
          <span className="text-label-lg text-on-surface">Role</span>
          <SegmentedControl
            label="Role"
            value={role}
            onChange={handleRoleChange}
            options={[
              { value: "cashier", label: "Cashier", disabled: submitting },
              { value: "manager", label: "Manager", disabled: submitting },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-end gap-sm">
          <div className="min-w-[140px] flex-1">
            <TextField
              ref={pinInputRef}
              label="Temporary PIN"
              name="temporaryPin"
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              error={pinError ?? undefined}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, "").slice(0, 4));
                if (pinError) setPinError(null);
              }}
              disabled={submitting}
              className="font-semibold tracking-widest tabular-nums"
            />
          </div>
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              setPin(generateTemporaryPin());
              if (pinError) setPinError(null);
            }}
            disabled={submitting}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            className="shrink-0"
          >
            Generate
          </Button>
        </div>

        <div className="rounded-card border border-outline-variant bg-surface-container-low p-md">
          <h3 className="mb-xs text-label-lg text-on-surface">Permissions</h3>
          <div className="divide-y divide-outline-variant">
            <Switch
              label="Edit prices"
              description={
                role === "cashier" ? "Managers and owners only" : undefined
              }
              checked={normalizedPerms.canEditPrice}
              disabled={submitting || role === "cashier"}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canEditPrice: checked }))
              }
            />
            <Switch
              label="Void sales"
              description={
                role === "cashier" ? "Managers and owners only" : undefined
              }
              checked={normalizedPerms.canVoid}
              disabled={submitting || role === "cashier"}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canVoid: checked }))
              }
            />
            <Switch
              label="Give discounts"
              checked={normalizedPerms.canDiscount}
              disabled={submitting}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canDiscount: checked }))
              }
            />
            <Switch
              label="View reports"
              description={
                role === "cashier" ? "Managers and owners only" : undefined
              }
              checked={normalizedPerms.canViewReports}
              disabled={submitting || role === "cashier"}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canViewReports: checked }))
              }
            />
            <Switch
              label="Create open orders"
              checked={normalizedPerms.canCreateOrder}
              disabled={submitting}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canCreateOrder: checked }))
              }
            />
            <Switch
              label="Mark orders preparing / ready"
              checked={normalizedPerms.canMarkReady}
              disabled={submitting}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canMarkReady: checked }))
              }
            />
            <Switch
              label="Change final order weights"
              checked={normalizedPerms.canEditOrderWeight}
              disabled={submitting}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({
                  ...prev,
                  canEditOrderWeight: checked,
                }))
              }
            />
            <Switch
              label="Cancel open orders"
              checked={normalizedPerms.canCancelOrder}
              disabled={submitting}
              onCheckedChange={(checked) =>
                setPermissions((prev) => ({ ...prev, canCancelOrder: checked }))
              }
            />
          </div>
        </div>
      </form>
    </BottomSheet>
  );
}
