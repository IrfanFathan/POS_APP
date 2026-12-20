"use client";

import {
  Banknote,
  CheckCircle2,
  MessageCircle,
  Pencil,
  RotateCcw,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Alert, Button, EmptyState, ErrorRetry } from "@/components/ui";
import { cn } from "@/lib/cn";
import type {
  CustomerDetailData,
  LedgerTimelineEntry,
} from "@/lib/customers/queries";
import {
  formatDisplayPhone,
  formatIstTime,
  getIstDateGroupLabel,
} from "@/lib/customers/validation";
import { formatPaise } from "@/lib/format";
import { CustomerFormSheet } from "./CustomerFormSheet";
import { RecordPaymentSheet } from "./RecordPaymentSheet";
import { RemindCustomerSheet } from "./RemindCustomerSheet";

type Props = {
  initialData: CustomerDetailData;
  currentStaffName: string;
};

type TimelineGroup = {
  key: string;
  label: string;
  entries: LedgerTimelineEntry[];
};

function groupTimelineByIstDate(
  entries: LedgerTimelineEntry[],
): TimelineGroup[] {
  const groups: TimelineGroup[] = [];
  const indexMap = new Map<string, TimelineGroup>();
  for (const entry of entries) {
    const { key, label } = getIstDateGroupLabel(entry.createdAt);
    let group = indexMap.get(key);
    if (!group) {
      group = { key, label, entries: [] };
      indexMap.set(key, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups;
}

export function CustomerDetailClient({
  initialData,
  currentStaffName,
}: Props) {
  const router = useRouter();
  const [customerOverride, setCustomerOverride] =
    useState<CustomerDetailData["customer"]>(null);
  const [paymentOverride, setPaymentOverride] = useState<{
    baseSig: string;
    balancePaise: number;
    entries: LedgerTimelineEntry[];
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const baseSig = `${initialData.balancePaise}|${initialData.timeline.length}`;
  const customer = customerOverride ?? initialData.customer;
  const activePaymentOverride =
    paymentOverride && paymentOverride.baseSig === baseSig
      ? paymentOverride
      : null;

  const balancePaise = activePaymentOverride
    ? activePaymentOverride.balancePaise
    : initialData.balancePaise;

  const timeline = useMemo(() => {
    if (!activePaymentOverride) return initialData.timeline;
    const existingIds = new Set(initialData.timeline.map((e) => e.id));
    const extras = activePaymentOverride.entries.filter(
      (e) => !existingIds.has(e.id),
    );
    return [...extras, ...initialData.timeline];
  }, [initialData.timeline, activePaymentOverride]);

  const groups = useMemo(() => groupTimelineByIstDate(timeline), [timeline]);

  if (initialData.error) {
    return (
      <ErrorRetry
        message={initialData.error}
        onRetry={() => router.refresh()}
      />
    );
  }

  if (initialData.notFound || !customer) {
    return (
      <EmptyState
        title="Customer not found"
        description="This customer does not exist in your store."
        action={
          <Link
            href="/customers"
            className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl text-label-lg text-on-primary"
          >
            Back to customers
          </Link>
        }
      />
    );
  }

  const hasDue = balancePaise > 0;
  const hasAdvance = balancePaise < 0;
  const displayPhone = formatDisplayPhone(customer.phone);
  const hasPhone = Boolean(displayPhone);

  return (
    <div className="flex flex-1 flex-col gap-lg">
      {/* Feedback banner after recording payment or updating customer */}
      {feedback && (
        <div role="status" aria-live="polite">
          <Alert variant="success">{feedback}</Alert>
        </div>
      )}

      {/* Balance recompute mismatch alert */}
      {initialData.balanceMismatch && (
        <Alert variant="danger">
          Balance check mismatch detected. Showing recomputed ledger total (
          {formatPaise(initialData.recomputedBalancePaise)}). Contact the owner
          to review the account.
        </Alert>
      )}

      {/* Customer identity strip with quick Edit button */}
      <div className="flex items-start justify-between gap-sm">
        <div className="flex min-w-0 flex-col">
          <p className="text-title-lg text-on-surface malayalam-text">
            {customer.name}
          </p>
          <p className="text-body-md text-on-surface-variant tabular-nums">
            {displayPhone ?? "No phone number saved"}
          </p>
          {customer.notes && (
            <p className="mt-xs text-body-md text-on-surface-variant malayalam-text">
              {customer.notes}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={`Edit ${customer.name}`}
          onClick={() => setEditOpen(true)}
          className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-button border border-outline-variant bg-surface text-on-surface hover:bg-surface-container"
        >
          <Pencil className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Large Balance Card */}
      <section
        aria-label="Customer balance"
        className={cn(
          "flex flex-wrap items-center justify-between gap-md rounded-card border p-lg",
          hasDue
            ? "border-danger bg-danger-container text-on-danger-container"
            : "border-success bg-success-container text-on-success-container",
        )}
      >
        <div className="flex flex-col gap-xs">
          <span className="inline-flex items-center gap-xs text-label-md">
            {hasDue ? (
              <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {hasDue
                ? "Outstanding due"
                : hasAdvance
                  ? "Advance balance"
                  : "Balance clear"}
            </span>
          </span>
          <p
            data-testid="customer-balance-amount"
            className="text-display-lg tabular-nums"
          >
            {hasDue
              ? formatPaise(balancePaise)
              : hasAdvance
                ? formatPaise(Math.abs(balancePaise))
                : "Paid up"}
          </p>
        </div>

        <span
          className={cn(
            "rounded-chip px-md py-xs text-label-md",
            hasDue
              ? "bg-danger text-on-danger"
              : "bg-success text-on-success",
          )}
        >
          {hasDue ? "due" : hasAdvance ? "advance" : "paid"}
        </span>
      </section>

      {/* Three 64px Action Buttons */}
      <section aria-label="Customer actions" className="flex flex-col gap-sm">
        <Button
          type="button"
          variant="commit"
          size="lg"
          fullWidth
          leftIcon={<Banknote className="h-5 w-5" aria-hidden="true" />}
          onClick={() => {
            setFeedback(null);
            setPaymentOpen(true);
          }}
        >
          Record payment
        </Button>

        {initialData.hasLastOrder && initialData.lastOrderSaleId ? (
          <Link
            href={`/sell?repeatSale=${encodeURIComponent(initialData.lastOrderSaleId)}&customerId=${encodeURIComponent(customer.id)}`}
            className="inline-flex h-16 w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container active:scale-[0.98]"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            <span>Repeat last order</span>
          </Link>
        ) : (
          <div className="flex flex-col gap-xs">
            <button
              type="button"
              disabled
              className="inline-flex h-16 w-full cursor-not-allowed items-center justify-center gap-sm rounded-button border border-outline-variant bg-surface-container text-label-lg text-on-surface-variant opacity-70"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              <span>Repeat last order</span>
            </button>
            <p className="text-center text-body-md text-on-surface-variant">
              No past orders yet
            </p>
          </div>
        )}

        <div className="flex flex-col gap-xs">
          <button
            type="button"
            disabled={!hasPhone}
            onClick={() => setRemindOpen(true)}
            className={cn(
              "inline-flex h-16 w-full items-center justify-center gap-sm rounded-button border-2 text-label-lg transition-colors duration-state-change",
              hasPhone
                ? "border-success bg-surface text-success hover:bg-success-container active:scale-[0.98]"
                : "cursor-not-allowed border-outline-variant bg-surface-container text-on-surface-variant opacity-70",
            )}
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
            <span>Remind on WhatsApp</span>
          </button>
          {!hasPhone && (
            <p className="text-center text-body-md text-on-surface-variant">
              No phone number saved
            </p>
          )}
        </div>
      </section>

      {/* Date-grouped History Timeline */}
      <section aria-label="Account history" className="flex flex-col gap-md">
        <h2 className="text-title-lg text-on-surface">History</h2>

        {groups.length === 0 ? (
          <EmptyState
            title="No history yet"
            description="Credit sales and payments for this customer will appear here."
          />
        ) : (
          groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-sm">
              <h3 className="text-label-md text-on-surface-variant">
                {group.label}
              </h3>
              <ul className="flex flex-col gap-sm">
                {group.entries.map((entry) => {
                  const timeStr = formatIstTime(entry.createdAt);
                  const modeLabel =
                    entry.paymentMode === "upi"
                      ? "UPI"
                      : entry.paymentMode === "cash"
                        ? "Cash"
                        : null;
                  const runningDue = entry.runningBalancePaise > 0;
                  const runningAdv = entry.runningBalancePaise < 0;

                  let titleText: string;
                  let titleColor = "text-on-surface";

                  if (entry.entryType === "debit") {
                    if (
                      entry.saleTotalPaise !== null &&
                      entry.salePaidPaise !== null &&
                      entry.saleDuePaise !== null
                    ) {
                      titleText = `Sale ${formatPaise(entry.saleTotalPaise)}, paid ${formatPaise(entry.salePaidPaise)}, due ${formatPaise(entry.saleDuePaise)}`;
                    } else {
                      titleText = `Credit sale due ${formatPaise(entry.amountPaise)}`;
                    }
                  } else if (entry.entryType === "payment") {
                    titleText = `Payment received ${formatPaise(entry.amountPaise)}`;
                    titleColor = "text-success";
                  } else {
                    titleText = `Void reversal ${formatPaise(entry.amountPaise)}`;
                    titleColor = "text-on-surface-variant";
                  }

                  const metaParts = [entry.staffName];
                  if (timeStr) metaParts.push(timeStr);
                  if (modeLabel) metaParts.push(modeLabel);

                  return (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-md rounded-card border border-outline-variant bg-surface p-md"
                    >
                      <div className="flex min-w-0 flex-col gap-xs">
                        <p
                          className={cn(
                            "text-title-md tabular-nums",
                            titleColor,
                            entry.saleVoided &&
                              entry.entryType === "debit" &&
                              "line-through",
                          )}
                        >
                          {titleText}
                          {entry.saleVoided && entry.entryType === "debit"
                            ? " (Voided)"
                            : ""}
                        </p>
                        <p className="text-body-md text-on-surface-variant malayalam-text">
                          {metaParts.join(" • ")}
                        </p>
                        {entry.note && entry.entryType === "payment" && (
                          <p className="text-body-md text-on-surface-variant malayalam-text">
                            {entry.note}
                          </p>
                        )}
                      </div>

                      <span
                        className={cn(
                          "shrink-0 text-label-md tabular-nums",
                          runningDue
                            ? "text-danger"
                            : runningAdv
                              ? "text-success"
                              : "text-on-surface-variant",
                        )}
                      >
                        {runningDue
                          ? `${formatPaise(entry.runningBalancePaise)} due`
                          : runningAdv
                            ? `${formatPaise(Math.abs(entry.runningBalancePaise))} adv`
                            : "Paid up"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      <RecordPaymentSheet
        isOpen={paymentOpen}
        customerId={customer.id}
        customerName={customer.name}
        currentBalancePaise={balancePaise}
        onClose={() => setPaymentOpen(false)}
        onRecorded={(result) => {
          const newEntry: LedgerTimelineEntry = {
            id: result.id,
            entryType: "payment",
            amountPaise: result.amountPaise,
            paymentMode: result.paymentMode,
            note: result.note,
            createdAt: result.createdAt,
            staffName: currentStaffName,
            saleId: null,
            saleTotalPaise: null,
            salePaidPaise: null,
            saleDuePaise: null,
            saleVoided: false,
            runningBalancePaise: result.customerBalancePaise,
          };
          setPaymentOverride((prev) => {
            const existing =
              prev && prev.baseSig === baseSig ? prev.entries : [];
            const alreadyPresent = existing.some((e) => e.id === newEntry.id);
            return {
              baseSig,
              balancePaise: result.customerBalancePaise,
              entries: alreadyPresent ? existing : [newEntry, ...existing],
            };
          });
          setFeedback(
            result.replayed
              ? `Payment of ${formatPaise(result.amountPaise)} was already recorded.`
              : `Payment of ${formatPaise(result.amountPaise)} saved.`,
          );
          setPaymentOpen(false);
          router.refresh();
        }}
      />

      <RemindCustomerSheet
        isOpen={remindOpen}
        customerName={customer.name}
        customerPhone={customer.phone}
        storeName={initialData.storeName}
        balancePaise={balancePaise}
        onClose={() => setRemindOpen(false)}
      />

      <CustomerFormSheet
        isOpen={editOpen}
        mode="edit"
        initialCustomer={{
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          notes: customer.notes,
        }}
        onClose={() => setEditOpen(false)}
        onSaved={(saved) => {
          setCustomerOverride({
            ...customer,
            name: saved.name,
            phone: saved.phone,
            notes: saved.notes,
          });
          setFeedback("Customer details updated.");
          setEditOpen(false);
          router.refresh();
        }}
      />

    </div>
  );
}
