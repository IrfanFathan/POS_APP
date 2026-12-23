"use client";

import {
  CheckCircle2,
  ChevronRight,
  Download,
  ReceiptText,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Chip, EmptyState, ErrorRetry } from "@/components/ui";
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

  return (
    <div className="flex flex-1 flex-col gap-md">
      {/* Date Range Chips */}
      <div className="flex flex-col gap-sm">
        <div
          role="group"
          aria-label="Report date range"
          className="flex flex-wrap items-center gap-sm"
        >
          <Chip
            selected={range === "today" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "today" });
            }}
          >
            Today
          </Chip>
          <Chip
            selected={range === "7d" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "7d" });
            }}
          >
            7 days
          </Chip>
          <Chip
            selected={range === "30d" && !showCustom}
            onClick={() => {
              setCustomOpenOverride({ sig: propSig, open: false });
              navigateWith({ nextRange: "30d" });
            }}
          >
            30 days
          </Chip>
          <Chip
            selected={showCustom || range === "custom"}
            onClick={() => setCustomOpenOverride({ sig: propSig, open: true })}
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
            className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md"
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
                  className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-sm py-xs text-body-md text-on-surface tabular-nums focus:border-primary"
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
                  className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-sm py-xs text-body-md text-on-surface tabular-nums focus:border-primary"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-touch-min w-full rounded-button bg-primary px-lg text-label-lg text-on-primary hover:brightness-95"
            >
              Apply
            </button>
          </form>
        )}

        {/* Staff Filter */}
        <div className="flex items-center gap-sm">
          <label
            htmlFor={staffSelectId}
            className="shrink-0 text-label-md text-on-surface"
          >
            Staff
          </label>
          <select
            id={staffSelectId}
            value={selectedStaffId}
            onChange={(e) => navigateWith({ nextStaff: e.target.value })}
            className="min-h-touch-min min-w-0 flex-1 rounded-button border border-outline bg-surface px-md py-xs text-body-md text-on-surface malayalam-text focus:border-primary"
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

      {/* Total Sales Card */}
      <section
        aria-label="Total sales summary"
        className="flex flex-col gap-xs rounded-card border border-outline-variant bg-surface p-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <span className="text-label-lg text-on-surface-variant">
            Total sales • {rangeLabel}
          </span>
          <Link
            href={salesLogHref}
            className="inline-flex min-h-touch-min items-center gap-xs text-label-md text-primary hover:underline"
          >
            <span>View sales log</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
        <div aria-live="polite" aria-atomic="true" className="flex flex-col gap-xs">
          <p
            data-testid="reports-total-sales"
            className="text-display-lg text-on-surface tabular-nums"
          >
            {formatPaise(initialReport.totalSalesPaise)}
          </p>
          <p className="text-body-md text-on-surface-variant tabular-nums">
            {initialReport.totalBills}{" "}
            {initialReport.totalBills === 1 ? "bill" : "bills"}
            {initialReport.totalBills > 0 && ` • Average ${formatPaise(avgPaise)}`}
            {initialReport.voidedBills > 0 &&
              ` • ${initialReport.voidedBills} voided`}
          </p>
        </div>
      </section>

      {/* Payment Mode Cards */}
      <section
        aria-label="Sales by payment mode"
        className="grid grid-cols-1 gap-sm min-[400px]:grid-cols-3"
      >
        <div className="flex min-w-0 flex-col gap-xs rounded-card border border-outline-variant bg-surface p-md">
          <span className="text-label-md text-on-surface-variant">Cash</span>
          <span className="break-words text-title-lg text-on-surface tabular-nums">
            {formatPaise(initialReport.cashPaise)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-xs rounded-card border border-outline-variant bg-surface p-md">
          <span className="text-label-md text-on-surface-variant">UPI</span>
          <span className="break-words text-title-lg text-on-surface tabular-nums">
            {formatPaise(initialReport.upiPaise)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-xs rounded-card border border-outline-variant bg-surface p-md">
          <span className="text-label-md text-on-surface-variant">Credit</span>
          <span className="break-words text-title-lg text-on-surface tabular-nums">
            {formatPaise(initialReport.creditPaise)}
          </span>
        </div>
      </section>

      {initialReport.splitPaidPaise > 0 && (
        <p className="text-body-md text-on-surface-variant tabular-nums">
          Split paid (Cash/UPI): {formatPaise(initialReport.splitPaidPaise)}
        </p>
      )}

      {/* Outstanding Debit Card */}
      {(() => {
        const hasDue = initialReport.outstandingDuePaise > 0;
        return (
          <Link
            href="/customers"
            className={cn(
              "flex flex-wrap items-center justify-between gap-md rounded-card border px-lg py-md transition-opacity duration-state-change hover:opacity-95",
              hasDue
                ? "border-danger bg-danger-container text-on-danger-container"
                : "border-success bg-success-container text-on-success-container",
            )}
          >
            <div className="flex min-w-0 items-center gap-md">
              {hasDue ? (
                <Wallet className="h-6 w-6 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2
                  className="h-6 w-6 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="flex min-w-0 flex-col">
                <span className="text-title-md tabular-nums">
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
          {/* Top 5 Items Chart with explicit text labels */}
          <section
            aria-label="Top 5 items sold"
            className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg"
          >
            <h2 className="text-title-lg text-on-surface">Top 5 items</h2>
            <ul className="flex flex-col gap-sm">
              {initialReport.topItems.map((item) => {
                const qtyLabel =
                  item.unit === "kg"
                    ? formatGrams(item.qtySum)
                    : `${item.qtySum} ${item.unit}`;
                const actualPct =
                  maxItemRevenue > 0
                    ? Math.round((item.revenuePaise / maxItemRevenue) * 100)
                    : 0;
                const visualWidthPct = actualPct > 0 ? Math.max(6, actualPct) : 0;
                return (
                  <li
                    key={`${item.productId}-${item.productName}-${item.unit}`}
                    className="flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-sm text-body-md">
                      <span className="break-words text-title-md text-on-surface malayalam-text">
                        {item.productName}
                      </span>
                      <span className="text-on-surface-variant tabular-nums">
                        {qtyLabel} • {formatPaise(item.revenuePaise)}
                      </span>
                    </div>
                    <div
                      role="img"
                      aria-label={`${item.productName}: ${qtyLabel}, ${formatPaise(item.revenuePaise)} (${actualPct}% of top item)`}
                      className="h-2.5 w-full overflow-hidden rounded-chip bg-surface-container"
                    >
                      <div
                        className="h-full rounded-chip bg-primary"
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
            className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-lg"
          >
            <h2 className="text-title-lg text-on-surface">Sales by staff</h2>
            <ul className="divide-y divide-outline-variant">
              {initialReport.salesByStaff.map((st) => (
                <li
                  key={st.staffId}
                  className="flex flex-wrap items-center justify-between gap-sm py-sm"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="break-words text-title-md text-on-surface malayalam-text">
                      {st.staffName}
                    </span>
                    <span className="text-body-md text-on-surface-variant tabular-nums">
                      {st.billsCount}{" "}
                      {st.billsCount === 1 ? "bill" : "bills"}
                    </span>
                  </div>
                  <span className="text-title-md text-on-surface tabular-nums">
                    {formatPaise(st.totalPaise)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          </div>
        </>
      )}

      {/* Export CSV Action */}
      <a
        href={exportHref}
        download
        className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface px-md py-sm text-center text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container active:scale-[0.98]"
      >
        <Download className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <span>Export CSV</span>
      </a>
    </div>
  );
}
