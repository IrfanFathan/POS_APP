"use client";

import { KeyRound, RefreshCw, Save, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { RoleBadge } from "@/components/staff/RoleBadge";
import {
  Alert,
  BottomSheet,
  Button,
  Dialog,
  ErrorRetry,
  SegmentedControl,
  Switch,
  TextField,
} from "@/components/ui";
import {
  generateTemporaryPin,
  getStaffInitials,
  normalizeStaffPermissionsForRole,
  type ManageableStaffRole,
  type StaffPermissionFlags,
} from "@/lib/auth/staff-validation";
import { cn } from "@/lib/cn";
import { formatIstTime, formatPaise, formatPaymentMode } from "@/lib/format";
import type { StaffMemberDetail } from "@/lib/staff/queries";

type Props = {
  initialMember: StaffMemberDetail;
};

type SavedOverride = {
  forMemberSignature: string;
  role: ManageableStaffRole;
  canEditPrice: boolean;
  canVoid: boolean;
  canDiscount: boolean;
  canViewReports: boolean;
  canCreateOrder: boolean;
  canMarkReady: boolean;
  canEditOrderWeight: boolean;
  canCancelOrder: boolean;
  isActive: boolean;
};

type SaveApiResponse = {
  staff?: {
    role: ManageableStaffRole;
    canEditPrice: boolean;
    canVoid: boolean;
    canDiscount: boolean;
    canViewReports: boolean;
    canCreateOrder: boolean;
    canMarkReady: boolean;
    canEditOrderWeight: boolean;
    canCancelOrder: boolean;
  };
  error?: string;
};

type ResetPinResponse = {
  ok?: boolean;
  error?: string;
};

type DeactivateApiResponse = {
  staff?: {
    id: string;
    isActive: boolean;
  };
  error?: string;
};

function getMemberSignature(member: StaffMemberDetail): string {
  return `${member.id}:${member.role}:${member.canEditPrice}:${member.canVoid}:${member.canDiscount}:${member.canViewReports}:${member.canCreateOrder}:${member.canMarkReady}:${member.canEditOrderWeight}:${member.canCancelOrder}:${member.isActive}`;
}

export function StaffDetailClient({ initialMember }: Props) {
  const router = useRouter();
  const resetFormId = useId();
  const savingRef = useRef(false);
  const resettingPinRef = useRef(false);
  const deactivatingRef = useRef(false);
  const resetPinInputRef = useRef<HTMLInputElement>(null);
  const saveAlertRef = useRef<HTMLDivElement>(null);

  const [savedOverride, setSavedOverride] = useState<SavedOverride | null>(null);
  const initialSignature = getMemberSignature(initialMember);

  const member = useMemo<StaffMemberDetail>(() => {
    if (savedOverride && savedOverride.forMemberSignature === initialSignature) {
      return {
        ...initialMember,
        role: savedOverride.role,
        canEditPrice: savedOverride.canEditPrice,
        canVoid: savedOverride.canVoid,
        canDiscount: savedOverride.canDiscount,
        canViewReports: savedOverride.canViewReports,
        canCreateOrder: savedOverride.canCreateOrder,
        canMarkReady: savedOverride.canMarkReady,
        canEditOrderWeight: savedOverride.canEditOrderWeight,
        canCancelOrder: savedOverride.canCancelOrder,
        isActive: savedOverride.isActive,
      };
    }
    return initialMember;
  }, [initialMember, initialSignature, savedOverride]);

  const [draftRole, setDraftRole] = useState<ManageableStaffRole>(() =>
    initialMember.role === "owner" ? "manager" : initialMember.role,
  );
  const [draftPermissions, setDraftPermissions] = useState<StaffPermissionFlags>(
    () => ({
      canEditPrice: initialMember.canEditPrice,
      canVoid: initialMember.canVoid,
      canDiscount: initialMember.canDiscount,
      canViewReports: initialMember.canViewReports,
      canCreateOrder: initialMember.canCreateOrder,
      canMarkReady: initialMember.canMarkReady,
      canEditOrderWeight: initialMember.canEditOrderWeight,
      canCancelOrder: initialMember.canCancelOrder,
    }),
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canRetrySave, setCanRetrySave] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetPin, setResetPin] = useState(() => generateTemporaryPin());
  const [resettingPin, setResettingPin] = useState(false);
  const [resetPinError, setResetPinError] = useState<string | null>(null);
  const [resetServerError, setResetServerError] = useState<string | null>(null);
  const [canRetryReset, setCanRetryReset] = useState(false);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [canRetryDeactivate, setCanRetryDeactivate] = useState(false);

  const isOwnerTarget = member.role === "owner";
  const effectivePermissions = isOwnerTarget
    ? normalizeStaffPermissionsForRole("owner", draftPermissions)
    : normalizeStaffPermissionsForRole(draftRole, draftPermissions);

  const hasChanges =
    !isOwnerTarget &&
    (draftRole !== member.role ||
      effectivePermissions.canEditPrice !== member.canEditPrice ||
      effectivePermissions.canVoid !== member.canVoid ||
      effectivePermissions.canDiscount !== member.canDiscount ||
      effectivePermissions.canViewReports !== member.canViewReports ||
      effectivePermissions.canCreateOrder !== member.canCreateOrder ||
      effectivePermissions.canMarkReady !== member.canMarkReady ||
      effectivePermissions.canEditOrderWeight !== member.canEditOrderWeight ||
      effectivePermissions.canCancelOrder !== member.canCancelOrder);

  function handleRoleChange(nextRole: ManageableStaffRole) {
    setDraftRole(nextRole);
    setSaveMessage(null);
    setSaveError(null);
    setCanRetrySave(false);
    setDraftPermissions((prev) =>
      normalizeStaffPermissionsForRole(nextRole, prev),
    );
  }

  async function handleSavePermissions() {
    if (savingRef.current || isOwnerTarget) return;

    savingRef.current = true;
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    setCanRetrySave(false);

    try {
      const response = await fetch(`/api/staff/${member.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          role: draftRole,
          ...effectivePermissions,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as SaveApiResponse;
      if (!response.ok || !body.staff) {
        setSaveError(body.error ?? "Could not save permissions. Try again.");
        setCanRetrySave(response.status >= 500);
        return;
      }

      setSavedOverride({
        forMemberSignature: initialSignature,
        role: body.staff.role,
        canEditPrice: body.staff.canEditPrice,
        canVoid: body.staff.canVoid,
        canDiscount: body.staff.canDiscount,
        canViewReports: body.staff.canViewReports,
        canCreateOrder: body.staff.canCreateOrder,
        canMarkReady: body.staff.canMarkReady,
        canEditOrderWeight: body.staff.canEditOrderWeight,
        canCancelOrder: body.staff.canCancelOrder,
        isActive: member.isActive,
      });
      setDraftRole(body.staff.role);
      setDraftPermissions({
        canEditPrice: body.staff.canEditPrice,
        canVoid: body.staff.canVoid,
        canDiscount: body.staff.canDiscount,
        canViewReports: body.staff.canViewReports,
        canCreateOrder: body.staff.canCreateOrder,
        canMarkReady: body.staff.canMarkReady,
        canEditOrderWeight: body.staff.canEditOrderWeight,
        canCancelOrder: body.staff.canCancelOrder,
      });
      setSaveMessage("Permissions saved.");
      router.refresh();
    } catch {
      setSaveError("Network error. Could not save permissions.");
      setCanRetrySave(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleResetPinSubmit() {
    if (resettingPinRef.current || isOwnerTarget) return;

    const trimmed = resetPin.trim();
    setResetPinError(null);
    setResetServerError(null);
    setCanRetryReset(false);

    if (!/^[0-9]{4}$/.test(trimmed)) {
      setResetPinError("Enter a 4-digit PIN.");
      resetPinInputRef.current?.focus();
      return;
    }

    resettingPinRef.current = true;
    setResettingPin(true);

    try {
      const response = await fetch(`/api/staff/${member.id}/reset-pin`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: trimmed }),
      });

      const body = (await response.json().catch(() => ({}))) as ResetPinResponse;
      if (!response.ok || !body.ok) {
        setResetServerError(body.error ?? "Could not reset PIN. Try again.");
        setCanRetryReset(response.status >= 500);
        return;
      }

      setResetOpen(false);
      setSaveError(null);
      setSaveMessage(`Temporary PIN updated for ${member.name}.`);
    } catch {
      setResetServerError("Network error. Could not reset PIN.");
      setCanRetryReset(true);
    } finally {
      resettingPinRef.current = false;
      setResettingPin(false);
    }
  }

  async function handleConfirmDeactivate() {
    if (deactivatingRef.current || isOwnerTarget || !member.isActive) return;

    deactivatingRef.current = true;
    setDeactivating(true);
    setDeactivateError(null);
    setCanRetryDeactivate(false);

    try {
      const response = await fetch(`/api/staff/${member.id}/deactivate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as DeactivateApiResponse;
      if (!response.ok || !body.staff) {
        setDeactivateError(body.error ?? "Could not deactivate staff. Try again.");
        setCanRetryDeactivate(response.status >= 500);
        return;
      }

      setSavedOverride({
        forMemberSignature: initialSignature,
        role: member.role === "owner" ? "manager" : member.role,
        canEditPrice: member.canEditPrice,
        canVoid: member.canVoid,
        canDiscount: member.canDiscount,
        canViewReports: member.canViewReports,
        canCreateOrder: member.canCreateOrder,
        canMarkReady: member.canMarkReady,
        canEditOrderWeight: member.canEditOrderWeight,
        canCancelOrder: member.canCancelOrder,
        isActive: false,
      });
      setDraftRole(member.role === "owner" ? "manager" : member.role);
      setDraftPermissions({
        canEditPrice: member.canEditPrice,
        canVoid: member.canVoid,
        canDiscount: member.canDiscount,
        canViewReports: member.canViewReports,
        canCreateOrder: member.canCreateOrder,
        canMarkReady: member.canMarkReady,
        canEditOrderWeight: member.canEditOrderWeight,
        canCancelOrder: member.canCancelOrder,
      });
      setDeactivateOpen(false);
      setSaveError(null);
      setSaveMessage(
        `${member.name} has been deactivated and logged out. Their sales history stays on record.`,
      );
      router.refresh();
      requestAnimationFrame(() => {
        saveAlertRef.current?.focus();
      });
    } catch {
      setDeactivateError("Network error. Could not deactivate staff.");
      setCanRetryDeactivate(true);
    } finally {
      deactivatingRef.current = false;
      setDeactivating(false);
    }
  }

  return (
    <div className="flex flex-col gap-md">
      {/* Staff Profile Card */}
      <section className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div className="flex min-w-0 items-center gap-md">
            <span
              aria-hidden="true"
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-title-md font-semibold",
                isOwnerTarget
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container text-on-surface",
              )}
            >
              {getStaffInitials(member.name)}
            </span>
            <div className="flex min-w-0 flex-col gap-xs">
              <div className="flex flex-wrap items-center gap-xs">
                <h2 className="line-clamp-2 text-title-lg text-on-surface malayalam-text">
                  {member.name}
                </h2>
                <RoleBadge role={member.role} />
                {!member.isActive && (
                  <span className="rounded-chip border border-outline-variant bg-surface-container px-sm py-0.5 text-label-sm text-on-surface-variant">
                    Inactive
                  </span>
                )}
              </div>
              <p className="text-body-md text-on-surface-variant tabular-nums">
                +91 {member.phone}
              </p>
            </div>
          </div>
        </div>

        {!isOwnerTarget && member.isActive && (
          <Button
            type="button"
            variant="outlined"
            fullWidth
            onClick={() => {
              setResetPin(generateTemporaryPin());
              setResetPinError(null);
              setResetServerError(null);
              setCanRetryReset(false);
              setResetOpen(true);
            }}
            leftIcon={
              <KeyRound className="h-5 w-5 text-primary" aria-hidden="true" />
            }
          >
            Reset PIN
          </Button>
        )}
      </section>

      <div
        ref={saveAlertRef}
        tabIndex={-1}
        aria-live="polite"
        aria-atomic="true"
        className={cn("focus:outline-none", !saveMessage && "sr-only")}
      >
        {saveMessage ? <Alert variant="success">{saveMessage}</Alert> : null}
      </div>
      {saveError &&
        (canRetrySave ? (
          <ErrorRetry
            message={saveError}
            onRetry={() => void handleSavePermissions()}
          />
        ) : (
          <Alert variant="danger">{saveError}</Alert>
        ))}

      {/* Role + Permission Switches */}
      <section className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <h3 className="text-title-md text-on-surface">
            Role &amp; permissions
          </h3>
          {isOwnerTarget && (
            <span className="text-label-sm text-primary">
              Owner permissions locked on
            </span>
          )}
        </div>

        {!isOwnerTarget && (
          <div className="flex flex-col gap-xs pb-xs">
            <span className="text-label-md text-on-surface-variant">Role</span>
            <SegmentedControl
              label="Role"
              value={draftRole}
              onChange={handleRoleChange}
              options={[
                {
                  value: "cashier",
                  label: "Cashier",
                  disabled: saving || !member.isActive,
                },
                {
                  value: "manager",
                  label: "Manager",
                  disabled: saving || !member.isActive,
                },
              ]}
            />
          </div>
        )}

        <div className="divide-y divide-hairline-soft">
          <Switch
            label="Edit prices"
            description={
              !isOwnerTarget && draftRole === "cashier"
                ? "Available for Manager and Owner roles"
                : undefined
            }
            checked={effectivePermissions.canEditPrice}
            disabled={
              isOwnerTarget ||
              !member.isActive ||
              draftRole === "cashier" ||
              saving
            }
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({ ...prev, canEditPrice: checked }));
            }}
          />
          <Switch
            label="Void sales"
            description={
              !isOwnerTarget && draftRole === "cashier"
                ? "Available for Manager and Owner roles"
                : undefined
            }
            checked={effectivePermissions.canVoid}
            disabled={
              isOwnerTarget ||
              !member.isActive ||
              draftRole === "cashier" ||
              saving
            }
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({ ...prev, canVoid: checked }));
            }}
          />
          <Switch
            label="Give discounts"
            checked={effectivePermissions.canDiscount}
            disabled={isOwnerTarget || !member.isActive || saving}
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({ ...prev, canDiscount: checked }));
            }}
          />
          <Switch
            label="View reports"
            description={
              !isOwnerTarget && draftRole === "cashier"
                ? "Available for Manager and Owner roles"
                : undefined
            }
            checked={effectivePermissions.canViewReports}
            disabled={
              isOwnerTarget ||
              !member.isActive ||
              draftRole === "cashier" ||
              saving
            }
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({
                ...prev,
                canViewReports: checked,
              }));
            }}
          />
          <Switch
            label="Create open orders"
            checked={effectivePermissions.canCreateOrder}
            disabled={isOwnerTarget || !member.isActive || saving}
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({
                ...prev,
                canCreateOrder: checked,
              }));
            }}
          />
          <Switch
            label="Mark orders preparing / ready"
            checked={effectivePermissions.canMarkReady}
            disabled={isOwnerTarget || !member.isActive || saving}
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({
                ...prev,
                canMarkReady: checked,
              }));
            }}
          />
          <Switch
            label="Change final order weights"
            checked={effectivePermissions.canEditOrderWeight}
            disabled={isOwnerTarget || !member.isActive || saving}
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({
                ...prev,
                canEditOrderWeight: checked,
              }));
            }}
          />
          <Switch
            label="Cancel open orders"
            description={
              !isOwnerTarget && draftRole === "cashier"
                ? "Cashier can cancel only before preparation starts"
                : undefined
            }
            checked={effectivePermissions.canCancelOrder}
            disabled={isOwnerTarget || !member.isActive || saving}
            onCheckedChange={(checked) => {
              setSaveMessage(null);
              setDraftPermissions((prev) => ({
                ...prev,
                canCancelOrder: checked,
              }));
            }}
          />
        </div>

        {!isOwnerTarget && member.isActive && (
          <div className="pt-sm">
            <Button
              type="button"
              variant="commit"
              size="lg"
              fullWidth
              disabled={!hasChanges}
              isLoading={saving}
              loadingText="Saving..."
              disabledHint={
                !hasChanges && !saving
                  ? "Change role or permissions to save"
                  : undefined
              }
              leftIcon={<Save className="h-5 w-5" aria-hidden="true" />}
              onClick={() => void handleSavePermissions()}
            >
              Save permissions
            </Button>
          </div>
        )}
      </section>

      {/* Sales Totals */}
      <section className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-xs rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
          <span className="text-label-md text-on-surface-variant">
            Today&apos;s sales
          </span>
          <span className="text-headline-md text-on-surface tabular-nums">
            {formatPaise(member.todaySalesPaise)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-xs rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
          <span className="text-label-md text-on-surface-variant">
            Last 7 days
          </span>
          <span className="text-headline-md text-on-surface tabular-nums">
            {formatPaise(member.last7DaysSalesPaise)}
          </span>
        </div>
      </section>

      {/* Recent Sales */}
      <section className="flex flex-col gap-xs rounded-card border border-outline-variant bg-surface p-md">
        <h3 className="pb-xs text-title-md text-on-surface">Recent sales</h3>
        {member.recentSales.length === 0 ? (
          <p className="py-sm text-body-md text-on-surface-variant">
            No sales recorded in the last 7 days.
          </p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {member.recentSales.map((sale) => (
              <li
                key={sale.id}
                className="flex items-center justify-between gap-sm py-sm"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-body-lg font-medium text-on-surface">
                    {sale.customerName}
                  </span>
                  <span className="text-body-md text-on-surface-variant tabular-nums">
                    {[
                      formatIstTime(sale.createdAt),
                      formatPaymentMode(sale.paymentMode),
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </span>
                </div>
                <span className="shrink-0 text-title-md text-on-surface tabular-nums">
                  {formatPaise(sale.totalPaise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!isOwnerTarget && member.isActive && (
        <Button
          type="button"
          variant="outlined-danger"
          size="lg"
          fullWidth
          leftIcon={<UserX className="h-5 w-5" aria-hidden="true" />}
          onClick={() => {
            setDeactivateError(null);
            setCanRetryDeactivate(false);
            setDeactivateOpen(true);
          }}
        >
          Deactivate staff
        </Button>
      )}

      <Dialog
        isOpen={deactivateOpen}
        onClose={() => {
          if (!deactivating) setDeactivateOpen(false);
        }}
        title={`Deactivate ${member.name}?`}
        description="They will be logged out immediately. Their past sales stay on record."
        closeOnBackdropClick={!deactivating}
        footer={
          <div className="grid w-full grid-cols-1 gap-sm min-[400px]:grid-cols-2">
            <Button
              type="button"
              variant="outlined"
              disabled={deactivating}
              onClick={() => setDeactivateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={deactivating}
              loadingText="Deactivating..."
              onClick={() => void handleConfirmDeactivate()}
            >
              Deactivate
            </Button>
          </div>
        }
      >
        {deactivateError &&
          (canRetryDeactivate ? (
            <ErrorRetry
              message={deactivateError}
              onRetry={() => void handleConfirmDeactivate()}
            />
          ) : (
            <Alert variant="danger">{deactivateError}</Alert>
          ))}
      </Dialog>

      <BottomSheet
        isOpen={resetOpen}
        onClose={() => {
          if (!resettingPin) setResetOpen(false);
        }}
        title="Reset staff PIN"
        subtitle={member.name}
        closeOnBackdropClick={!resettingPin}
        footer={
          <Button
            type="submit"
            form={resetFormId}
            variant="commit"
            size="lg"
            fullWidth
            isLoading={resettingPin}
            loadingText="Updating PIN..."
          >
            Save new PIN
          </Button>
        }
      >
        <form
          id={resetFormId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void handleResetPinSubmit();
          }}
          className="flex flex-col gap-md"
        >
          {resetServerError &&
            (canRetryReset ? (
              <ErrorRetry
                message={resetServerError}
                onRetry={() => void handleResetPinSubmit()}
              />
            ) : (
              <Alert variant="danger">{resetServerError}</Alert>
            ))}
          <div className="flex flex-wrap items-end gap-sm">
            <div className="min-w-[140px] flex-1">
              <TextField
                ref={resetPinInputRef}
                label="New 4-digit PIN"
                name="resetPin"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={resetPin}
                error={resetPinError ?? undefined}
                onChange={(event) => {
                  setResetPin(event.target.value.replace(/\D/g, "").slice(0, 4));
                  if (resetPinError) setResetPinError(null);
                }}
                disabled={resettingPin}
                className="font-semibold tracking-widest tabular-nums"
              />
            </div>
            <Button
              type="button"
              variant="outlined"
              onClick={() => {
                setResetPin(generateTemporaryPin());
                if (resetPinError) setResetPinError(null);
              }}
              disabled={resettingPin}
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              className="shrink-0"
            >
              Generate
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
