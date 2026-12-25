"use client";

import { ChevronRight, ClipboardList, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { OrderStatusBadge } from "@/components/orders/OrderBadges";
import { Chip, EmptyState, ErrorRetry, TextField } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatIstTime, formatPaise } from "@/lib/format";
import type { OrdersLogRow } from "@/lib/reports/queries";

type Props = {
  initialOrders: OrdersLogRow[];
  truncated: boolean;
  initialError: string | null;
};

type StatusFilter = "all" | "open" | "completed" | "cancelled";

export function OrdersLogClient({
  initialOrders,
  truncated,
  initialError,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialOrders.filter((row) => {
      const isOpen =
        row.status === "new" ||
        row.status === "preparing" ||
        row.status === "ready";
      if (filter === "open" && !isOpen) return false;
      if (filter === "completed" && row.status !== "completed") return false;
      if (filter === "cancelled" && row.status !== "cancelled") return false;

      if (!q) return true;
      return (
        row.tokenNumber.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        (row.billNumber ?? "").toLowerCase().includes(q)
      );
    });
  }, [filter, initialOrders, query]);

  if (initialError) {
    return (
      <ErrorRetry
        message={initialError}
        isRetrying={isPending}
        onRetry={() => startTransition(() => router.refresh())}
      />
    );
  }

  return (
    <div className="flex flex-col gap-md">
      <TextField
        label="Search token, bill #, or customer"
        placeholder="e.g. T-12, B-000123, Rahim"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        leftAdornment={<Search className="h-4 w-4" aria-hidden="true" />}
      />

      <div
        role="group"
        aria-label="Filter orders by status"
        className="flex flex-wrap gap-xs"
      >
        <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
          All
        </Chip>
        <Chip selected={filter === "open"} onClick={() => setFilter("open")}>
          Open
        </Chip>
        <Chip
          selected={filter === "completed"}
          onClick={() => setFilter("completed")}
        >
          Completed
        </Chip>
        <Chip
          selected={filter === "cancelled"}
          onClick={() => setFilter("cancelled")}
        >
          Cancelled
        </Chip>
      </div>

      {truncated && (
        <p className="text-label-md text-on-surface-variant">
          Showing latest 200 orders in range.
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-7 w-7" />}
          title="No orders found"
          description="Try a different date range or status filter."
        />
      ) : (
        <ul className="divide-y divide-hairline-soft rounded-card border border-hairline-soft bg-surface shadow-sm">
          {filtered.map((row) => {
            const isCancelled = row.status === "cancelled";
            return (
              <li key={row.id} className="first:rounded-t-card last:rounded-b-card">
                <Link
                  href={`/orders/${row.id}`}
                  className="flex min-h-[64px] items-center justify-between gap-sm px-md py-sm transition-colors duration-state-change hover:bg-surface-container-low"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-xs">
                      <span
                        className={cn(
                          "text-title-md text-primary tabular-nums",
                          isCancelled && "line-through opacity-70",
                        )}
                      >
                        {row.tokenNumber}
                      </span>
                      <OrderStatusBadge status={row.status} />
                      {row.billNumber && (
                        <span className="text-label-sm text-on-surface-variant tabular-nums">
                          {row.billNumber}
                        </span>
                      )}
                      {row.isWaste && (
                        <span className="rounded-chip bg-danger-container px-xs py-0.5 text-label-sm text-on-danger-container">
                          Waste
                        </span>
                      )}
                    </div>
                    <span className="truncate text-body-md text-on-surface malayalam-text">
                      {row.customerName} • {formatIstTime(row.createdAt)}
                      {row.cancelReason ? ` • ${row.cancelReason}` : ""}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-xs">
                    <span
                      className={cn(
                        "text-title-md tabular-nums",
                        isCancelled
                          ? "text-on-surface-variant line-through"
                          : "text-on-surface",
                      )}
                    >
                      {formatPaise(row.totalPaise)}
                    </span>
                    <ChevronRight
                      className="h-5 w-5 text-on-surface-variant"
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

