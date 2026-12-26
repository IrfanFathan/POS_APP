"use client";

import {
  Ban,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  QrCode,
  ReceiptText,
  Split,
  TrendingUp,
  UserCheck,
  Wallet,
  X,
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
import type {
  ReportRangeKey,
  ReportTrendBucket,
} from "@/lib/reports/validation";

type Props = {
  initialReport: SalesReportData;
  salesTrend?: ReportTrendBucket[];
  range: ReportRangeKey;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  selectedStaffId: string;
};

export function ReportsClient({
  initialReport,
  salesTrend = [],
  range,
  rangeLabel,
  startDate,
  endDate,
  selectedStaffId,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [exportFeedback, setExportFeedback] = useState(false);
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

  const totalStaffPaise = initialReport.salesByStaff.reduce(
    (sum, s) => sum + Math.max(0, s.totalPaise),
    0,
  );

  const maxStaffTotal = initialReport.salesByStaff.reduce(
    (max, s) => Math.max(max, s.totalPaise),
    0,
  );

  const maxTrendPaise = salesTrend.reduce(
    (max, b) => Math.max(max, b.totalPaise),
    0,
  );

  const selectedStaffName =
    selectedStaffId !== "all"
      ? initialReport.staffOptions.find((s) => s.id === selectedStaffId)?.name ??
        null
      : null;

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

  const paymentTotal = paymentModes.reduce(
    (sum, m) => sum + Math.max(0, m.paise),
    0,
  );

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
  const hasDue = initialReport.outstandingDuePaise > 0;

  return (
    <div className="flex flex-1 flex-col gap-md lg:gap-lg">
      {/* Filter Toolbar */}
      <section
        aria-label="Report filters"
        className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
      >
        <div className="flex flex-col gap-sm lg:flex-row lg:items-center lg:justify-between">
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
              onClick={() =>
                setCustomOpenOverride({ sig: propSig, open: true })
              }
              className="shrink-0 whitespace-nowrap"
            >
              Custom
            </Chip>
          </div>

          <div className="flex flex-wrap items-center gap-sm border-t border-hairline-soft pt-sm lg:border-t-0 lg:pt-0">
            {selectedStaffName && (
              <button
                type="button"
                onClick={() => navigateWith({ nextStaff: "all" })}
                className="inline-flex min-h-[36px] items-center gap-xs rounded-chip bg-primary-container px-sm py-xs text-label-sm font-semibold text-on-primary-container transition-colors hover:bg-primary-disabled"
              >
                <span className="truncate malayalam-text">
                  Staff: {selectedStaffName}
                </span>
                <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
            <div className="flex min-w-0 flex-1 items-center gap-sm lg:w-64 lg:flex-initial">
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
                className="min-h-touch-min min-w-0 flex-1 rounded-button border border-outline-variant bg-surface-container-low px-md py-xs text-body-md text-on-surface malayalam-text transition-colors focus:border-on-surface"
              >
                <option value="all">All staff</option>
                {initialReport.staffOptions.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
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
            className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface-container-low p-md lg:flex-row lg:items-end"
          >
            <div className="grid flex-1 grid-cols-1 gap-sm min-[360px]:grid-cols-2">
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
              className="min-h-touch-min w-full rounded-button bg-primary px-xl text-label-lg font-semibold text-on-primary transition-colors hover:bg-primary-active lg:w-auto"
            >
              Apply
            </button>
          </form>
        )}
      </section>

      {/* Row 1: Sales Overview 4-Card KPI Grid */}
      <section
        aria-label="Total sales summary"
        className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2 md:gap-md lg:grid-cols-4"
      >
        <div className="flex min-w-0 flex-col justify-between gap-sm rounded-card border border-hairline-soft border-t-2 border-t-primary bg-surface p-md shadow-card-float min-[360px]:col-span-2 lg:col-span-1 lg:p-lg">
          <div className="flex items-center justify-between gap-xs">
            <span className="inline-flex items-center gap-1.5 text-label-md font-medium text-on-surface-variant">
              <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Total sales • {rangeLabel}</span>
            </span>
          </div>
          <div
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-wrap items-baseline justify-between gap-xs"
          >
            <p
              data-testid="reports-total-sales"
              className="text-display-lg font-bold tracking-tight text-on-surface tabular-nums"
            >
              {formatPaise(initialReport.totalSalesPaise)}
            </p>
            <Link
              href={salesLogHref}
              className="inline-flex items-center gap-0.5 text-label-md font-semibold text-primary-active hover:underline"
            >
              <span>Sales log</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg">
          <div className="flex items-center justify-between gap-xs">
            <span className="text-label-md text-on-surface-variant">
              Average bill
            </span>
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
            >
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-headline-lg font-bold text-on-surface tabular-nums">
              {formatPaise(avgPaise)}
            </span>
            <span className="text-label-sm text-on-surface-variant">
              Per active bill
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg">
          <div className="flex items-center justify-between gap-xs">
            <span className="text-label-md text-on-surface-variant">
              Total bills
            </span>
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-success-container text-success"
            >
              <ReceiptText className="h-4 w-4" />
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-headline-lg font-bold text-on-surface tabular-nums">
              {initialReport.totalBills}
            </span>
            <span className="text-label-sm text-on-surface-variant">
              Completed bills
            </span>
          </div>
        </div>

        <div
          className={cn(
            "flex min-w-0 flex-col justify-between gap-sm rounded-card border p-md shadow-sm lg:p-lg",
            initialReport.voidedBills > 0
              ? "border-danger/30 bg-danger-container/50"
              : "border-hairline-soft bg-surface",
          )}
        >
          <div className="flex items-center justify-between gap-xs">
            <span className="text-label-md text-on-surface-variant">
              Voided bills
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                initialReport.voidedBills > 0
                  ? "bg-danger-container text-danger"
                  : "bg-surface-container text-on-surface-variant",
              )}
            >
              <Ban className="h-4 w-4" />
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span
              className={cn(
                "text-headline-lg font-bold tabular-nums",
                initialReport.voidedBills > 0
                  ? "text-danger"
                  : "text-on-surface",
              )}
            >
              {initialReport.voidedBills}
            </span>
            <span className="text-label-sm text-on-surface-variant">
              Excluded from revenue
            </span>
          </div>
        </div>
      </section>

      {/* Row 2: Payment Breakdown Grid + Distribution Bar */}
      <div className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg">
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <h2 className="text-title-lg text-on-surface">
            Payment breakdown
          </h2>
          {paymentTotal > 0 && (
            <span className="text-label-sm text-on-surface-variant tabular-nums">
              Total accounted: {formatPaise(paymentTotal)}
            </span>
          )}
        </div>

        <section
          aria-label="Sales by payment mode"
          className="grid grid-cols-2 gap-sm md:grid-cols-4 md:gap-md"
        >
          {paymentModes.map((mode) => {
            const Icon = mode.icon;
            const sharePct =
              paymentTotal > 0
                ? Math.round((Math.max(0, mode.paise) / paymentTotal) * 100)
                : 0;
            return (
              <div
                key={mode.label}
                className="flex min-w-0 flex-col justify-between gap-sm rounded-card border border-hairline-soft bg-surface-container-low p-md"
              >
                <div className="flex items-center justify-between gap-xs">
                  <span className="text-label-md font-medium text-on-surface-variant">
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
                <div className="flex flex-wrap items-baseline justify-between gap-xs tabular-nums">
                  <span className="break-words text-title-lg font-bold text-on-surface">
                    {formatPaise(mode.paise)}
                  </span>
                  {paymentTotal > 0 && (
                    <span className="text-label-sm text-on-surface-variant">
                      {sharePct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {paymentTotal > 0 && (
          <div className="flex flex-col gap-xs pt-1">
            <div
              role="img"
              aria-label={`Payment distribution: ${paymentModes
                .map(
                  (m) =>
                    `${m.label} ${Math.round((Math.max(0, m.paise) / paymentTotal) * 100)}%`,
                )
                .join(", ")}`}
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container"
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
            <div className="flex flex-wrap items-center gap-x-md gap-y-1 text-label-sm text-on-surface-variant tabular-nums">
              {paymentModes.map((mode) => {
                const pct = Math.round(
                  (Math.max(0, mode.paise) / paymentTotal) * 100,
                );
                return (
                  <span
                    key={mode.label}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("h-2 w-2 rounded-full", mode.barClass)}
                    />
                    <span>
                      {mode.label} {pct}%
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Real Sales Trend Chart (when real buckets exist for active filter) */}
      {salesTrend.length > 0 && initialReport.totalBills > 0 && (
        <section
          aria-label="Sales over time"
          className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-xs">
            <div className="flex flex-col">
              <h2 className="text-title-lg text-on-surface">
                Sales trend • {rangeLabel}
              </h2>
              <span className="text-label-sm text-on-surface-variant">
                {range === "today"
                  ? "Revenue by time of day (IST)"
                  : "Daily completed bill revenue (IST)"}
              </span>
            </div>
            <span className="text-label-sm text-on-surface-variant tabular-nums">
              Peak: {formatPaise(maxTrendPaise)}
            </span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div
              className={cn(
                "flex h-40 items-end gap-xs pt-4",
                salesTrend.length > 10 ? "min-w-[540px]" : "w-full",
              )}
            >
              {salesTrend.map((bucket) => {
                const heightPct =
                  maxTrendPaise > 0 && bucket.totalPaise > 0
                    ? Math.max(8, Math.round((bucket.totalPaise / maxTrendPaise) * 100))
                    : 0;
                return (
                  <div
                    key={bucket.key}
                    title={`${bucket.label}: ${formatPaise(bucket.totalPaise)} (${bucket.billsCount} ${bucket.billsCount === 1 ? "bill" : "bills"})`}
                    aria-label={`${bucket.label}: ${formatPaise(bucket.totalPaise)} from ${bucket.billsCount} bills`}
                    className="group flex h-full min-w-[24px] flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    {bucket.totalPaise > 0 && salesTrend.length <= 8 && (
                      <span className="hidden text-[11px] font-semibold text-on-surface-variant tabular-nums sm:inline">
                        {formatPaise(bucket.totalPaise)}
                      </span>
                    )}
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        className={cn(
                          "w-full max-w-[40px] rounded-t-md transition-colors duration-state-change",
                          heightPct > 0
                            ? "bg-primary group-hover:bg-primary-active"
                            : "h-1 bg-surface-container-high",
                        )}
                        style={
                          heightPct > 0 ? { height: `${heightPct}%` } : undefined
                        }
                      />
                    </div>
                    <span className="max-w-full truncate text-[11px] text-on-surface-variant tabular-nums">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Row 3 Desktop: Orders & Wait Time (8 cols) + Outstanding Credit & Exports (4 cols) */}
      <div className="grid grid-cols-1 gap-md lg:grid-cols-12">
        {initialReport.ordersReport ? (
          <section
            aria-label="Orders and waiting time"
            className="flex flex-col justify-between gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:col-span-8 lg:p-lg"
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

            <div className="grid grid-cols-2 gap-sm sm:grid-cols-4">
              <div className="flex min-w-0 flex-col gap-xs rounded-card bg-surface-container-low p-md">
                <span className="inline-flex items-center gap-xs text-label-md text-on-surface-variant">
                  <ClipboardList
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Total orders</span>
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
                  <span className="truncate">Avg prep wait</span>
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
                <span
                  className={cn(
                    "text-label-sm tabular-nums",
                    initialReport.ordersReport.urgentExceededCount > 0
                      ? "font-semibold text-danger"
                      : "text-on-surface-variant",
                  )}
                >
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
        ) : null}

        <div
          className={cn(
            "flex flex-col gap-sm",
            initialReport.ordersReport ? "lg:col-span-4" : "lg:col-span-12",
          )}
        >
          {/* Outstanding Customer Credit Card */}
          <Link
            href="/customers"
            className={cn(
              "flex flex-1 items-center justify-between gap-md rounded-card border px-lg py-md shadow-sm transition-[opacity,box-shadow] duration-state-change hover:shadow-card-float",
              hasDue
                ? "border-danger bg-danger-container text-on-danger-container"
                : "border-success bg-success-container text-on-success-container",
            )}
          >
            <div className="flex min-w-0 items-center gap-md">
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/90",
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

          {/* Reporting Actions & CSV Export Card */}
          <div className="flex flex-col gap-xs rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
            <a
              href={exportHref}
              onClick={() => {
                setExportFeedback(true);
                setTimeout(() => setExportFeedback(false), 3000);
              }}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface px-md py-sm text-center text-label-lg font-semibold text-on-surface transition-[background-color,box-shadow] duration-state-change hover:bg-surface-container hover:shadow-card-float"
            >
              <Download
                className="h-5 w-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>Export CSV</span>
            </a>
            {exportFeedback && (
              <p
                role="status"
                className="text-center text-label-sm font-medium text-success"
              >
                Preparing CSV export for {rangeLabel}…
              </p>
            )}
            <div className="grid grid-cols-2 gap-xs pt-0.5">
              <Link
                href={salesLogHref}
                className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-surface-container-low px-sm text-label-md font-medium text-on-surface transition-colors hover:bg-surface-container"
              >
                Sales log
              </Link>
              <Link
                href={ordersLogHref}
                className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-surface-container-low px-sm text-label-md font-medium text-on-surface transition-colors hover:bg-surface-container"
              >
                Orders log
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4 Desktop: Top 5 Items & Sales by Staff */}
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
        <div className="grid grid-cols-1 gap-md lg:grid-cols-2">
          {/* Top 5 Items Chart */}
          <section
            aria-label="Top 5 items sold"
            className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg"
          >
            <div className="flex items-center justify-between gap-sm">
              <h2 className="text-title-lg text-on-surface">Top 5 items</h2>
              <span className="text-label-sm text-on-surface-variant">
                By revenue
              </span>
            </div>
            {initialReport.topItems.some((item) => item.hasDerivedQuantity) && (
              <p className="text-label-sm text-on-surface-variant">
                Quantities marked with ~ include estimated weight from amount
                sales.
              </p>
            )}
            <ul className="flex flex-col gap-md">
              {initialReport.topItems.map((item, idx) => {
                const rawQtyLabel =
                  item.unit === "kg"
                    ? formatGrams(item.qtySum)
                    : `${item.qtySum} ${item.unit}`;
                const qtyAccessibleLabel = item.hasDerivedQuantity
                  ? `about ${rawQtyLabel}`
                  : rawQtyLabel;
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
                          {item.hasDerivedQuantity ? (
                            <>
                              <span aria-hidden="true">~{rawQtyLabel}</span>
                              <span className="sr-only">about {rawQtyLabel}</span>
                            </>
                          ) : (
                            rawQtyLabel
                          )}
                        </span>
                      </div>
                    </div>
                    <div
                      role="img"
                      aria-label={`${item.productName}: ${qtyAccessibleLabel}, ${formatPaise(item.revenuePaise)} (${actualPct}% of top item)`}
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
            className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm lg:p-lg"
          >
            <div className="flex items-center justify-between gap-sm">
              <div className="flex flex-col">
                <h2 className="text-title-lg text-on-surface">
                  Sales by staff
                </h2>
                <span className="text-label-sm text-on-surface-variant">
                  Tap a member to filter
                </span>
              </div>
              <span className="text-label-sm text-on-surface-variant tabular-nums">
                {initialReport.salesByStaff.length}{" "}
                {initialReport.salesByStaff.length === 1 ? "member" : "members"}
              </span>
            </div>
            <ul className="divide-y divide-hairline-soft">
              {initialReport.salesByStaff.map((st) => {
                const widthPct =
                  maxStaffTotal > 0
                    ? Math.max(8, Math.round((st.totalPaise / maxStaffTotal) * 100))
                    : 0;
                const sharePct =
                  totalStaffPaise > 0
                    ? Math.round((st.totalPaise / totalStaffPaise) * 100)
                    : 0;
                const isStaffFiltered = selectedStaffId === st.staffId;
                return (
                  <li key={st.staffId} className="py-xs first:pt-0 last:pb-0">
                    <button
                      type="button"
                      aria-pressed={isStaffFiltered}
                      onClick={() =>
                        navigateWith({
                          nextStaff: isStaffFiltered ? "all" : st.staffId,
                        })
                      }
                      className={cn(
                        "flex w-full flex-col gap-xs rounded-card p-sm text-left transition-colors duration-state-change hover:bg-surface-container-low",
                        isStaffFiltered && "bg-primary-container",
                      )}
                    >
                      <div className="flex items-center justify-between gap-md">
                        <div className="flex min-w-0 flex-1 items-center gap-sm">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-label-md font-bold",
                              isStaffFiltered
                                ? "bg-primary text-on-primary"
                                : "bg-primary-container text-on-primary-container",
                            )}
                          >
                            {isStaffFiltered ? (
                              <UserCheck className="h-4 w-4" />
                            ) : (
                              getStaffInitials(st.staffName)
                            )}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="break-words text-title-md text-on-surface malayalam-text">
                              {st.staffName}
                            </span>
                            <span className="text-label-sm text-on-surface-variant tabular-nums">
                              {st.billsCount}{" "}
                              {st.billsCount === 1 ? "bill" : "bills"} •{" "}
                              {sharePct}% share
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-title-md font-semibold text-on-surface tabular-nums">
                          {formatPaise(st.totalPaise)}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-2 w-full overflow-hidden rounded-full bg-surface-container"
                      >
                        <div
                          className="h-full rounded-full bg-[#222222]/80"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
