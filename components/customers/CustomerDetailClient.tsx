"use client";

import {
  ArrowDownLeft,
  Banknote,
  CheckCircle2,
  MessageCircle,
  Pencil,
  ReceiptText,
  RotateCcw,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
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
import { formatBillNumber, formatPaise } from "@/lib/format";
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
  serverNowIso: string,
): TimelineGroup[] {
  const now = new Date(serverNowIso);
  const groups: TimelineGroup[] = [];
  const indexMap = new Map<string, TimelineGroup>();
  for (const entry of entries) {
    const { key, label } = getIstDateGroupLabel(entry.createdAt, now);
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
  const noOrdersHintId = useId();
  const noPhoneHintId = useId();

  const serverCustSig = initialData.customer
    ? `${initialData.customer.name}|${initialData.customer.phone ?? ""}|${initialData.customer.notes}`
    : "";

  const [customerOverride, setCustomerOverride] = useState<{
    baseSig: string;
    customer: NonNullable<CustomerDetailData["customer"]>;
  } | null>(null);

  const [optimisticPayments, setOptimisticPayments] = useState<
    Array<{
      entry: LedgerTimelineEntry;
      balanceAfterPaise: number;
    }>
  >([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const customer =
    customerOverride && customerOverride.baseSig === serverCustSig
      ? customerOverride.customer
      : initialData.customer;

  const { timeline, balancePaise } = useMemo(() => {
    const serverIds = new Set(initialData.timeline.map((e) => e.id));
    const pending = optimisticPayments.filter(
      (p) => !serverIds.has(p.entry.id),
    );
    if (pending.length === 0) {
      return {
        timeline: initialData.timeline,
        balancePaise: initialData.balancePaise,
      };
    }
    const latestPending = pending[0]!;
    return {
      timeline: [...pending.map((p) => p.entry), ...initialData.timeline],
      balancePaise: latestPending.balanceAfterPaise,
    };
  }, [initialData.timeline, initialData.balancePaise, optimisticPayments]);

  const groups = useMemo(
    () => groupTimelineByIstDate(timeline, initialData.serverNowIso),
    [timeline, initialData.serverNowIso],
  );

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
      {feedback && <Alert variant="success">{feedback}</Alert>}

      {/* Balance recompute mismatch alert */}
      {initialData.balanceMismatch && (
        <Alert variant="danger">
          Balance check mismatch detected between the balance view and ledger
          entries ({formatPaise(initialData.recomputedBalancePaise)}). Contact
          the owner to review the account.
        </Alert>
      )}

      {/* Customer identity strip with quick Edit button */}
      <div className="flex items-start justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex min-w-0 flex-col">
          <p className="break-words text-title-lg text-on-surface malayalam-text">
            {customer.name}
          </p>
          <p className="text-body-md text-on-surface-variant tabular-nums">
            {displayPhone ?? "No phone number saved"}
          </p>
          {customer.notes && (
            <p className="mt-xs break-words text-body-md text-on-surface-variant malayalam-text">
              {customer.notes}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={`Edit ${customer.name}`}
          onClick={() => setEditOpen(true)}
          className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container"
        >
          <Pencil className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Large Balance Card */}
      <section
        aria-label="Customer balance"
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          "flex flex-wrap items-center justify-between gap-md rounded-card border p-lg shadow-sm",
          hasDue
            ? "border-danger/30 bg-danger-container text-on-danger-container"
            : "border-success/30 bg-success-container text-on-success-container",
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
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface px-md py-sm text-center text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container active:scale-[0.98]"
          >
            <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Repeat last order</span>
          </Link>
        ) : (
          <div className="flex flex-col gap-xs">
            <button
              type="button"
              disabled
              aria-describedby={noOrdersHintId}
              className="inline-flex min-h-[64px] w-full cursor-not-allowed items-center justify-center gap-sm rounded-button border border-outline-variant bg-surface-container-high px-md py-sm text-center text-label-lg text-on-surface-variant"
            >
              <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Repeat last order</span>
            </button>
            <p
              id={noOrdersHintId}
              className="text-center text-body-md text-on-surface-variant"
            >
              No past orders yet
            </p>
          </div>
        )}

        <div className="flex flex-col gap-xs">
          <button
            type="button"
            disabled={!hasPhone}
            aria-describedby={!hasPhone ? noPhoneHintId : undefined}
            onClick={() => setRemindOpen(true)}
            className={cn(
              "inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button border px-md py-sm text-center text-label-lg transition-colors duration-state-change",
              hasPhone
                ? "border-outline bg-surface text-on-surface hover:bg-surface-container active:scale-[0.98]"
                : "cursor-not-allowed border-outline-variant bg-surface-container-high text-on-surface-variant",
            )}
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Remind on WhatsApp</span>
          </button>
          {!hasPhone && (
            <p
              id={noPhoneHintId}
              className="text-center text-body-md text-on-surface-variant"
            >
              No phone number saved
            </p>
          )}
        </div>
      </section>

      {/* Date-grouped History Timeline */}
      <section aria-label="Account history" className="flex flex-col gap-md">
        <div className="flex flex-wrap items-baseline justify-between gap-xs">
          <h2 className="text-title-lg text-on-surface">History</h2>
          {initialData.timelineTruncated && (
            <p className="text-label-md text-on-surface-variant tabular-nums">
              Showing latest {initialData.timeline.length} of{" "}
              {initialData.totalEntriesCount}
            </p>
          )}
        </div>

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
                  const billPrefix =
                    entry.saleBillNo &&
                    Number.isSafeInteger(entry.saleBillNo) &&
                    entry.saleBillNo > 0
                      ? `Bill ${formatBillNumber(entry.saleBillNo)} • `
                      : "";

                  if (entry.entryType === "debit") {
                    if (
                      entry.saleTotalPaise !== null &&
                      entry.salePaidPaise !== null &&
                      entry.saleDuePaise !== null
                    ) {
                      titleText = `${billPrefix}Sale ${formatPaise(entry.saleTotalPaise)}, paid ${formatPaise(entry.salePaidPaise)}, due ${formatPaise(entry.saleDuePaise)}`;
                    } else {
                      titleText = `${billPrefix}Credit sale due ${formatPaise(entry.amountPaise)}`;
                    }
                  } else if (entry.entryType === "payment") {
                    titleText = `Payment received ${formatPaise(entry.amountPaise)}`;
                    titleColor = "text-success";
                  } else {
                    titleText = `${billPrefix}Void reversal ${formatPaise(entry.amountPaise)}`;
                    titleColor = "text-on-surface-variant";
                  }

                  const metaParts = [entry.staffName];
                  if (timeStr) metaParts.push(timeStr);
                  if (modeLabel) metaParts.push(modeLabel);

                  return (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-start justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
                    >
                      <div className="flex min-w-[10rem] flex-1 items-start gap-sm">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                            entry.entryType === "payment"
                              ? "bg-success-container text-success"
                              : entry.entryType === "reversal"
                                ? "bg-surface-container text-on-surface-variant"
                                : "bg-primary-container/60 text-primary-active",
                          )}
                        >
                          {entry.entryType === "payment" ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : entry.entryType === "reversal" ? (
                            <RotateCcw className="h-4 w-4" />
                          ) : (
                            <ReceiptText className="h-4 w-4" />
                          )}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-xs">
                          <p
                            className={cn(
                              "break-words text-title-md tabular-nums",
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
                          <p className="break-words text-body-md text-on-surface-variant malayalam-text">
                            {metaParts.join(" • ")}
                          </p>
                          {entry.note && entry.entryType === "payment" && (
                            <p className="break-words text-body-md text-on-surface-variant malayalam-text">
                              {entry.note}
                            </p>
                          )}
                          {entry.saleId && entry.entryType === "debit" && (
                            <Link
                              href={`/sell/thank-you/${entry.saleId}`}
                              className="inline-flex w-fit items-center gap-xs rounded-full border border-outline-variant bg-surface-container-low px-sm py-1 text-label-md text-primary-active transition-colors duration-state-change hover:bg-surface-container"
                            >
                              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>View / Print bill</span>
                            </Link>
                          )}
                        </div>
                      </div>

                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-xs rounded-chip px-sm py-0.5 text-label-md tabular-nums",
                          runningDue
                            ? "bg-danger-container text-on-danger-container"
                            : runningAdv
                              ? "bg-success-container text-on-success-container"
                              : "bg-surface-container text-on-surface-variant",
                        )}
                      >
                        {runningDue && (
                          <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {runningDue
                            ? `${formatPaise(entry.runningBalancePaise)} due`
                            : runningAdv
                              ? `${formatPaise(Math.abs(entry.runningBalancePaise))} adv`
                              : "Paid up"}
                        </span>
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
            saleBillNo: null,
            saleTotalPaise: null,
            salePaidPaise: null,
            saleDuePaise: null,
            saleVoided: false,
            runningBalancePaise: result.customerBalancePaise,
          };
          setOptimisticPayments((prev) => {
            if (prev.some((p) => p.entry.id === newEntry.id)) return prev;
            return [
              { entry: newEntry, balanceAfterPaise: result.customerBalancePaise },
              ...prev,
            ];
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
        reminderTemplate={initialData.whatsappReminderTemplate}
        billFooter={initialData.billFooter}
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
            baseSig: serverCustSig,
            customer: {
              ...customer,
              name: saved.name,
              phone: saved.phone,
              notes: saved.notes,
            },
          });
          setFeedback("Customer details updated.");
          setEditOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
