"use client";

import {
  Banknote,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  QrCode,
  ReceiptText,
  Split,
  Wallet,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { getStaffInitials } from "@/lib/auth/staff-validation";
import { cn } from "@/lib/cn";
import { formatGrams, formatPaise } from "@/lib/format";
import type { SalesReportData } from "@/lib/reports/queries";
import type { ReportRangeKey } from "@/lib/reports/validation";

type Props = {
  initialReport: SalesReportData;
  range: ReportRangeKey;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  selectedStaffId: string;
};

export function ReportsClient({
  initialReport,
  range,
  rangeLabel,
  startDate,
  endDate,
  selectedStaffId,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const staffSelectId = useId();
  const customStartId = useId();
  const customEndId = useId();

  const propSig = `${range}|${startDate}|${endDate}`;
  const [customOpenOverride, setCustomOpenOverride] = useState<{
    sig: string;
    open: boolean;
  } | null>(null);
  const [draftDates, setDraftDates] = useState<{
    sig: string;
    start: string;
    end: string;
  } | null>(null);

  const showCustom =
    customOpenOverride && customOpenOverride.sig === propSig
      ? customOpenOverride.open
      : range === "custom";
  const customStart =
    draftDates && draftDates.sig === propSig ? draftDates.start : startDate;
  const customEnd =
    draftDates && draftDates.sig === propSig ? draftDates.end : endDate;

  function navigateWith(params: {
    nextRange?: ReportRangeKey;
    nextStart?: string;
    nextEnd?: string;
    nextStaff?: string;
  }) {
    const r = params.nextRange ?? range;
    const s = params.nextStaff ?? selectedStaffId;
    const q = new URLSearchParams();
    q.set("range", r);
    if (r === "custom") {
      q.set("start", params.nextStart ?? customStart);
      q.set("end", params.nextEnd ?? customEnd);
    }
    if (s && s !== "all") {
      q.set("staffId", s);
    }
    router.push(`/reports?${q.toString()}`);
  }

  if (initialReport.error) {
    return (
      <ErrorRetry
        message={initialReport.error}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  const avgPaise =
    initialReport.totalBills > 0
      ? Math.round(initialReport.totalSalesPaise / initialReport.totalBills)
      : 0;

  const maxItemRevenue = initialReport.topItems.reduce(
    (max, item) => Math.max(max, item.revenuePaise),
    0,
  );

  const maxStaffTotal = initialReport.salesByStaff.reduce(
    (max, s) => Math.max(max, s.totalPaise),
    0,
  );

  const paymentModes = [
    {
      label: "Cash",
      paise: initialReport.cashPaise,
      icon: Banknote,
      badgeClass: "bg-success-container text-success",
      barClass: "bg-success",
    },
    {
      label: "UPI",
      paise: initialReport.upiPaise,
      icon: QrCode,
      badgeClass: "bg-[#eef2ff] text-[#3730a3]",
      barClass: "bg-[#4f46e5]",
    },
    {
      label: "Credit",
      paise: initialReport.creditPaise,
      icon: ReceiptText,
      badgeClass: "bg-danger-container text-danger",
      barClass: "bg-danger",
    },
    {
      label: "Split",
      paise: initialReport.splitPaidPaise,
      icon: Split,
      badgeClass: "bg-primary-container text-primary-active",
      barClass: "bg-primary",
    },
  ] as const;

  const paymentTotal = paymentModes.reduce((sum, m) => sum + Math.max(0, m.paise), 0);

  const exportParams = new URLSearchParams();
  exportParams.set("range", range);
  if (range === "custom") {
    exportParams.set("start", startDate);
    exportParams.set("end", endDate);
  }
  if (selectedStaffId && selectedStaffId !== "all") {
    exportParams.set("staffId", selectedStaffId);
  }
  const exportHref = `/api/reports/export?${exportParams.toString()}`;
  const salesLogHref = `/reports/sales?${exportParams.toString()}`;
  const ordersLogHref = `/reports/orders?${exportParams.toString()}`;

  return (
    <div className="flex flex-1 flex-col gap-lg">
      {/* Filter Controls Card */}
      <section
        aria-label="Report filters"
        className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
      >
        <div
          role="group"
          aria-label="Report date range"
          className="flex flex-wrap items-center gap-xs sm:gap-sm"
        >
          <Chip
            selected={range === "today" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "today" });
            }}
            className="shrink-0 whitespace-nowrap"
          >
            Today
          </Chip>
          <Chip
            selected={range === "7d" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "7d" });
            }}
            className="shrink-0 whitespace-nowrap"
          >
            7 days
          </Chip>
          <Chip
            selected={range === "30d" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "30d" });
            }}
            className="shrink-0 whitespace-nowrap"
          >
            30 days
          </Chip>
          <Chip
            selected={showCustom || range === "custom"}
            onClick={() => setCustomOpenOverride({ sig: propSig, open: true })}
            className="shrink-0 whitespace-nowrap"
          >
            Custom
          </Chip>
        </div>

        {/* Custom date inputs */}
        {showCustom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCustomOpenOverride(null);
              navigateWith({
                nextRange: "custom",
                nextStart: customStart,
                nextEnd: customEnd,
              });
            }}
            className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface-container-low p-md"
          >
            <div className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-xs">
                <label
                  htmlFor={customStartId}
                  className="text-label-md text-on-surface"
                >
                  From
                </label>
                <input
                  id={customStartId}
                  type="date"
                  value={customStart}
                  max={customEnd || undefined}
                  onChange={(e) =>
                    setDraftDates({
                      sig: propSig,
                      start: e.target.value,
                      end: customEnd,
                    })
                  }
                  required
                  className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-sm py-xs text-body-md text-on-surface tabular-nums focus:border-on-surface"
                />
              </div>
              <div className="flex min-w-0 flex-col gap-xs">
                <label
                  htmlFor={customEndId}
                  className="text-label-md text-on-surface"
                >
                  To
                </label>
                <input
                  id={customEndId}
                  type="date"
                  value={customEnd}
                  min={customStart || undefined}
                  onChange={(e) =>
                    setDraftDates({
                      sig: propSig,
                      start: customStart,
                      end: e.target.value,
                    })
                  }
                  required
                  className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-sm py-xs text-body-md text-on-surface tabular-nums focus:border-on-surface"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-touch-min w-full rounded-button bg-primary px-lg text-label-lg font-semibold text-on-primary transition-colors hover:bg-primary-active"
            >
              Apply
            </button>
          </form>
        )}

        {/* Staff Filter */}
        <div className="flex items-center gap-sm border-t border-hairline-soft pt-sm">
          <label
            htmlFor={staffSelectId}
            className="shrink-0 text-label-md text-on-surface-variant"
          >
            Staff
          </label>
          <select
            id={staffSelectId}
            value={selectedStaffId}
            onChange={(e) => navigateWith({ nextStaff: e.target.value })}
            className="min-h-touch-min min-w-0 flex-1 rounded-button border border-outline-variant bg-surface-container-low px-md py-xs text-body-md text-on-surface malayalam-text focus:border-on-surface"
          >
            <option value="all">All staff</option>
            {initialReport.staffOptions.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Hero Revenue Summary Card */}
      <section
        aria-label="Total sales summary"
        className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg shadow-card-float"
      >
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <span className="inline-flex items-center rounded-chip bg-surface-container px-md py-xs text-label-md text-on-surface-variant">
            Total sales • {rangeLabel}
          </span>
          <Link
            href={salesLogHref}
            className="inline-flex min-h-touch-min items-center gap-xs text-label-lg font-semibold text-primary-active hover:underline"
          >
            <span>View sales log</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div aria-live="polite" aria-atomic="true" className="flex flex-col gap-sm">
          <p
            data-testid="reports-total-sales"
            className="text-display-lg font-bold tracking-tight text-on-surface tabular-nums sm:text-[32px] sm:leading-[38px]"
          >
            {formatPaise(initialReport.totalSalesPaise)}
          </p>

          <div className="grid grid-cols-3 gap-xs rounded-card bg-surface-container-low p-sm text-center tabular-nums">
            <div className="flex flex-col px-0.5">
              <span className="text-label-sm text-on-surface-variant">Bills</span>
              <span className="text-label-lg font-semibold text-on-surface min-[360px]:text-title-md">
                {initialReport.totalBills}
              </span>
            </div>
            <div className="flex flex-col border-x border-hairline-soft px-1">
              <span className="text-label-sm text-on-surface-variant">
                Avg bill
              </span>
              <span className="text-label-lg font-semibold text-on-surface min-[360px]:text-title-md">
                {formatPaise(avgPaise)}
              </span>
            </div>
            <div className="flex flex-col px-0.5">
              <span className="text-label-sm text-on-surface-variant">
                Voided
              </span>
              <span
                className={cn(
                  "text-label-lg font-semibold min-[360px]:text-title-md",
                  initialReport.voidedBills > 0
                    ? "text-danger"
                    : "text-on-surface",
                )}
              >
                {initialReport.voidedBills}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Payment Mode Cards + Proportional Mix Bar */}
      <div className="flex flex-col gap-sm">
        <section
          aria-label="Sales by payment mode"
          className="grid grid-cols-2 gap-sm md:grid-cols-4"
        >
          {paymentModes.map((mode) => {
            const Icon = mode.icon;
            return (
              <div
                key={mode.label}
                className="flex min-w-0 flex-col justify-between gap-sm rounded-card border border-outline-variant bg-surface p-md shadow-sm"
              >
                <div className="flex items-center justify-between gap-xs">
                  <span className="text-label-md text-on-surface-variant">
                    {mode.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      mode.badgeClass,
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <span className="break-words text-title-lg font-bold text-on-surface tabular-nums">
                  {formatPaise(mode.paise)}
                </span>
              </div>
            );
          })}
        </section>

        {paymentTotal > 0 && (
          <div
            aria-hidden="true"
            className="flex h-2 w-full overflow-hidden rounded-full bg-surface-container"
          >
            {paymentModes.map((mode) => {
              const pct = Math.max(0, (mode.paise / paymentTotal) * 100);
              if (pct <= 0) return null;
              return (
                <div
                  key={mode.label}
                  className={cn("h-full", mode.barClass)}
                  style={{ width: `${pct}%` }}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Open Orders & Wait Time Metrics (excluded from sales totals) */}
      {initialReport.ordersReport && (
        <section
          aria-label="Orders and waiting time"
          className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg shadow-sm"
        >
          <div className="flex items-start justify-between gap-sm">
            <div className="flex min-w-0 flex-col">
              <h2 className="text-title-lg text-on-surface">
                Orders &amp; wait time
              </h2>
              <span className="text-label-sm text-on-surface-variant">
                Excluded from sales until payment
              </span>
            </div>
            <Link
              href={ordersLogHref}
              className="inline-flex min-h-touch-min shrink-0 items-center gap-xs text-label-md font-semibold text-primary-active hover:underline"
            >
              <span>View orders log</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-sm md:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-xs rounded-card bg-surface-container-low p-md">
              <span className="inline-flex items-center gap-xs text-label-md text-on-surface-variant">
                <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Orders ({rangeLabel})</span>
              </span>
              <span className="text-headline-md font-bold text-on-surface tabular-nums">
                {initialReport.ordersReport.totalOrders}
              </span>
              <span className="text-label-sm text-on-surface-variant tabular-nums">
                {initialReport.ordersReport.openOrdersNow} open now
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-xs rounded-card bg-surface-container-low p-md">
              <span className="inline-flex items-center gap-xs text-label-md text-on-surface-variant">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Avg prep wait</span>
              </span>
              <span className="text-headline-md font-bold text-on-surface tabular-nums">
                {initialReport.ordersReport.avgPrepMinutes}m
              </span>
              <span className="text-label-sm text-on-surface-variant tabular-nums">
                {initialReport.ordersReport.avgTotalMinutes}m to payment
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-xs rounded-card bg-surface-container-low p-md">
              <span className="inline-flex items-center gap-xs text-label-md text-on-surface-variant">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>Completed</span>
              </span>
              <span className="text-headline-md font-bold text-success tabular-nums">
                {initialReport.ordersReport.completedOrders}
              </span>
              <span className="text-label-sm text-on-surface-variant tabular-nums">
                {initialReport.ordersReport.urgentExceededCount} urgent waits
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-xs rounded-card bg-surface-container-low p-md">
              <span className="inline-flex items-center gap-xs text-label-md text-on-surface-variant">
                <XCircle
                  className="h-4 w-4 shrink-0 text-danger"
                  aria-hidden="true"
                />
                <span>Cancelled</span>
              </span>
              <span className="text-headline-md font-bold text-danger tabular-nums">
                {initialReport.ordersReport.cancelledOrders}
              </span>
              <span className="text-label-sm text-on-surface-variant tabular-nums">
                {initialReport.ordersReport.wasteOrdersCount} waste (
                {formatPaise(initialReport.ordersReport.wasteEstimatedPaise)})
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Outstanding Debit Card */}
      {(() => {
        const hasDue = initialReport.outstandingDuePaise > 0;
        return (
          <Link
            href="/customers"
            className={cn(
              "flex flex-wrap items-center justify-between gap-md rounded-card border px-lg py-md shadow-sm transition-[opacity,box-shadow] duration-state-change hover:shadow-card-float",
              hasDue
                ? "border-danger bg-danger-container text-on-danger-container"
                : "border-success bg-success-container text-on-success-container",
            )}
          >
            <div className="flex min-w-0 items-center gap-md">
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface/80",
                  hasDue ? "text-danger" : "text-success",
                )}
              >
                {hasDue ? (
                  <Wallet className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="text-title-lg font-bold tabular-nums">
                  {hasDue
                    ? `${formatPaise(initialReport.outstandingDuePaise)} due`
                    : "No pending customer dues"}
                </span>
                <span className="text-body-md tabular-nums">
                  {initialReport.dueCustomerCount > 0
                    ? `From ${initialReport.dueCustomerCount} credit ${initialReport.dueCustomerCount === 1 ? "customer" : "customers"}`
                    : "All customer accounts paid up"}
                </span>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
          </Link>
        );
      })()}

      {/* Empty state for selected range vs charts */}
      {initialReport.totalBills === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" aria-hidden="true" />}
          title="No sales in this period"
          description="Completed bills for the selected date range and staff filter will appear here."
          action={
            <Link
              href="/sell"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl text-label-lg text-on-primary"
            >
              Go to Sell
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-md lg:grid-cols-2">
            {/* Top 5 Items Chart */}
            <section
              aria-label="Top 5 items sold"
              className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg shadow-sm"
            >
              <div className="flex items-center justify-between gap-sm">
                <h2 className="text-title-lg text-on-surface">Top 5 items</h2>
                <span className="text-label-sm text-on-surface-variant">
                  By revenue
                </span>
              </div>
              <ul className="flex flex-col gap-md">
                {initialReport.topItems.map((item, idx) => {
                  const qtyLabel =
                    item.unit === "kg"
                      ? formatGrams(item.qtySum)
                      : `${item.qtySum} ${item.unit}`;
                  const actualPct =
                    maxItemRevenue > 0
                      ? Math.round((item.revenuePaise / maxItemRevenue) * 100)
                      : 0;
                  const visualWidthPct =
                    actualPct > 0 ? Math.max(6, actualPct) : 0;
                  return (
                    <li
                      key={`${item.productId}-${item.productName}-${item.unit}`}
                      className="flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-md text-body-md">
                        <div className="flex min-w-0 flex-1 items-start gap-sm">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-label-sm font-bold tabular-nums",
                              idx === 0
                                ? "bg-primary text-on-primary"
                                : "bg-surface-container text-on-surface-variant",
                            )}
                          >
                            {idx + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words text-title-md font-medium text-on-surface malayalam-text">
                            {item.productName}
                          </span>
                        </div>
                        <div className="flex shrink-0 flex-col items-end text-right tabular-nums">
                          <span className="text-title-md font-semibold text-on-surface">
                            {formatPaise(item.revenuePaise)}
                          </span>
                          <span className="text-label-sm text-on-surface-variant">
                            {qtyLabel}
                          </span>
                        </div>
                      </div>
                      <div
                        role="img"
                        aria-label={`${item.productName}: ${qtyLabel}, ${formatPaise(item.revenuePaise)} (${actualPct}% of top item)`}
                        className="h-2 w-full overflow-hidden rounded-full bg-surface-container"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${visualWidthPct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Sales by Staff */}
            <section
              aria-label="Sales by staff"
              className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg shadow-sm"
            >
              <div className="flex items-center justify-between gap-sm">
                <h2 className="text-title-lg text-on-surface">Sales by staff</h2>
                <span className="text-label-sm text-on-surface-variant">
                  {initialReport.salesByStaff.length}{" "}
                  {initialReport.salesByStaff.length === 1 ? "member" : "members"}
                </span>
              </div>
              <ul className="divide-y divide-hairline-soft">
                {initialReport.salesByStaff.map((st) => {
                  const pct =
                    maxStaffTotal > 0
                      ? Math.max(8, Math.round((st.totalPaise / maxStaffTotal) * 100))
                      : 0;
                  return (
                    <li
                      key={st.staffId}
                      className="flex flex-col gap-xs py-sm first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-md">
                        <div className="flex min-w-0 flex-1 items-center gap-sm">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-md font-bold text-on-primary-container"
                          >
                            {getStaffInitials(st.staffName)}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="break-words text-title-md text-on-surface malayalam-text">
                              {st.staffName}
                            </span>
                            <span className="text-label-sm text-on-surface-variant tabular-nums">
                              {st.billsCount}{" "}
                              {st.billsCount === 1 ? "bill" : "bills"}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-title-md font-semibold text-on-surface tabular-nums">
                          {formatPaise(st.totalPaise)}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container"
                      >
                        <div
                          className="h-full rounded-full bg-on-surface/70"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <a
            href={exportHref}
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface px-md py-sm text-center text-label-lg font-semibold text-on-surface shadow-sm transition-[background-color,box-shadow] duration-state-change hover:bg-surface-container hover:shadow-card-float"
          >
            <Download className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span>Export CSV</span>
          </a>
        </>
      )}
    </div>
  );
}
