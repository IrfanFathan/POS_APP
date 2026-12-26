"use client";

import { ChevronRight, ReceiptText, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { Alert, Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatIstTime } from "@/lib/customers/validation";
import { formatPaise } from "@/lib/format";
import type { ReportStaffOption, SalesLogRow } from "@/lib/reports/queries";
import {
  SALE_MODE_LABELS,
  type ReportRangeKey,
} from "@/lib/reports/validation";

type StatusFilter = "all" | "active" | "voided";
type ModeFilter = "all" | "cash" | "upi" | "credit" | "split";

type Props = {
  initialSales: SalesLogRow[];
  truncated?: boolean;
  staffOptions: ReportStaffOption[];
  initialError: string | null;
  range: ReportRangeKey;
  startDate?: string;
  endDate?: string;
  selectedStaffId: string;
};

export function SalesLogClient({
  initialSales,
  truncated = false,
  staffOptions,
  initialError,
  range,
  startDate,
  endDate,
  selectedStaffId,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const searchId = useId();
  const staffSelectId = useId();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");

  function navigateWith(nextRange: ReportRangeKey, nextStaff: string) {
    const q = new URLSearchParams();
    q.set("range", nextRange);
    if (nextRange === "custom" && startDate && endDate) {
      q.set("start", startDate);
      q.set("end", endDate);
    }
    if (nextStaff && nextStaff !== "all") {
      q.set("staffId", nextStaff);
    }
    router.push(`/reports/sales?${q.toString()}`);
  }

  const filteredSales = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return initialSales.filter((sale) => {
      const isVoided = Boolean(sale.voidedAt);
      if (statusFilter === "active" && isVoided) return false;
      if (statusFilter === "voided" && !isVoided) return false;
      if (modeFilter !== "all" && sale.paymentMode !== modeFilter) return false;
      if (!trimmed) return true;
      const normalizedQuery = trimmed.replace(/^#/, "");
      const billNoStr = String(sale.billNo);
      return (
        sale.billNumber.toLowerCase().includes(normalizedQuery) ||
        billNoStr === normalizedQuery ||
        `b-${billNoStr}`.includes(normalizedQuery) ||
        sale.customerName.toLowerCase().includes(trimmed) ||
        sale.staffName.toLowerCase().includes(trimmed)
      );
    });
  }, [initialSales, query, statusFilter, modeFilter]);

  if (initialError) {
    return (
      <ErrorRetry
        message={initialError}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  const hasFilters =
    Boolean(query.trim()) || statusFilter !== "all" || modeFilter !== "all";

  return (
    <div className="flex flex-1 flex-col gap-md">
      {truncated && (
        <Alert variant="info">
          Showing the latest {initialSales.length} bills in this range. Narrow
          the date range or export CSV to see all bills.
        </Alert>
      )}

      {/* Search + Range + Staff */}
      <div className="flex flex-col gap-sm">
        <div className="relative flex items-center">
          <label htmlFor={searchId} className="sr-only">
            Search bill number or customer
          </label>
          <Search
            className="pointer-events-none absolute left-3 h-5 w-5 text-on-surface-variant"
            aria-hidden="true"
          />
          <input
            id={searchId}
            type="search"
            inputMode="search"
            placeholder="Search bill # or customer"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-touch-min w-full rounded-full border border-outline-variant bg-surface py-sm pl-10 pr-md text-body-md text-on-surface shadow-xs malayalam-text placeholder:text-on-surface-variant transition-colors duration-state-change focus:border-on-surface"
          />
        </div>

        <div
          role="group"
          aria-label="Date range"
          className="flex flex-wrap items-center gap-sm"
        >
          <Chip
            selected={range === "today"}
            onClick={() => navigateWith("today", selectedStaffId)}
          >
            Today
          </Chip>
          <Chip
            selected={range === "7d"}
            onClick={() => navigateWith("7d", selectedStaffId)}
          >
            7 days
          </Chip>
          <Chip
            selected={range === "30d"}
            onClick={() => navigateWith("30d", selectedStaffId)}
          >
            30 days
          </Chip>
          {range === "custom" && startDate && endDate && (
            <Chip
              selected
              onClick={() => navigateWith("custom", selectedStaffId)}
            >
              Custom
            </Chip>
          )}
        </div>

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
            onChange={(e) => navigateWith(range, e.target.value)}
            className="min-h-touch-min min-w-0 flex-1 rounded-button border border-outline bg-surface px-md py-xs text-body-md text-on-surface malayalam-text focus:border-primary"
          >
            <option value="all">All staff</option>
            {staffOptions.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filter by status"
          className="flex flex-wrap items-center gap-sm"
        >
          <Chip
            selected={statusFilter === "all"}
            onClick={() => setStatusFilter("all")}
          >
            All bills
          </Chip>
          <Chip
            selected={statusFilter === "active"}
            onClick={() => setStatusFilter("active")}
          >
            Active
          </Chip>
          <Chip
            selected={statusFilter === "voided"}
            onClick={() => setStatusFilter("voided")}
          >
            Voided
          </Chip>
        </div>

        <div
          role="group"
          aria-label="Filter by payment mode"
          className="flex flex-wrap items-center gap-sm"
        >
          {(["all", "cash", "upi", "credit", "split"] as const).map((m) => (
            <Chip
              key={m}
              selected={modeFilter === m}
              onClick={() => setModeFilter(m)}
            >
              {m === "all" ? "All modes" : SALE_MODE_LABELS[m]}
            </Chip>
          ))}
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {filteredSales.length}{" "}
        {filteredSales.length === 1 ? "bill" : "bills"} shown
      </p>

      {filteredSales.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" aria-hidden="true" />}
          title="No matching bills"
          description="Try clearing your search or changing the date or status filter."
          action={
            hasFilters ? (
              <Button
                type="button"
                variant="outlined"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                  setModeFilter("all");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-sm md:grid-cols-2">
          {filteredSales.map((sale) => {
            const isVoided = Boolean(sale.voidedAt);
            const timeStr = formatIstTime(sale.createdAt);
            return (
              <li key={sale.id}>
                <Link
                  href={`/reports/sales/${sale.id}`}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-sm rounded-card border border-hairline-soft p-md shadow-sm transition-[background-color,box-shadow] duration-state-change hover:shadow-card-float",
                    isVoided
                      ? "bg-surface-container-low hover:bg-surface-container"
                      : "bg-surface hover:bg-surface-container-low",
                  )}
                >
                  <div className="flex min-w-[10rem] flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-sm">
                      <span
                        className={cn(
                          "break-words text-title-md malayalam-text",
                          isVoided
                            ? "text-on-surface-variant line-through"
                            : "text-on-surface",
                        )}
                      >
                        {sale.customerName}
                      </span>
                      <span
                        className={cn(
                          "text-label-sm text-on-surface-variant tabular-nums",
                          isVoided && "line-through",
                        )}
                      >
                        {sale.billNumber}
                      </span>
                    </div>
                    <span className="break-words text-body-md text-on-surface-variant malayalam-text">
                      {timeStr ? `${timeStr} • ` : ""}
                      {sale.staffName}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-xs">
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={cn(
                          "text-title-md tabular-nums",
                          isVoided
                            ? "text-on-surface-variant line-through"
                            : "text-on-surface",
                        )}
                      >
                        {formatPaise(sale.totalPaise)}
                      </span>
                      {isVoided ? (
                        <span className="rounded-chip bg-surface-container-high px-sm py-0.5 text-label-sm text-on-surface-variant">
                          Voided
                        </span>
                      ) : sale.paymentMode === "credit" ? (
                        <span className="rounded-chip bg-danger-container px-sm py-0.5 text-label-sm text-on-danger-container">
                          Credit
                        </span>
                      ) : sale.paymentMode === "cash" ? (
                        <span className="rounded-chip bg-success-container px-sm py-0.5 text-label-sm text-on-success-container">
                          Cash
                        </span>
                      ) : (
                        <span className="rounded-chip bg-surface-container px-sm py-0.5 text-label-sm text-on-surface">
                          {SALE_MODE_LABELS[sale.paymentMode] ?? sale.paymentMode}
                        </span>
                      )}
                    </div>
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-on-surface-variant"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
