"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  ReceiptText,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { OrderStatus } from "@/lib/format";
import {
  classifyWaitMinutes,
  ORDER_STATUS_LABELS,
} from "@/lib/orders/validation";

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  const label = ORDER_STATUS_LABELS[status];

  switch (status) {
    case "new":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-xs rounded-chip border border-outline-variant bg-surface-container px-sm py-0.5 text-label-sm text-on-surface",
            className,
          )}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    case "preparing":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-xs rounded-chip bg-accent-container px-sm py-0.5 text-label-sm text-on-accent-container",
            className,
          )}
        >
          <ChefHat className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    case "ready":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-xs rounded-chip bg-success-container px-sm py-0.5 text-label-sm text-on-success-container",
            className,
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    case "completed":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-xs rounded-chip bg-success text-on-success px-sm py-0.5 text-label-sm",
            className,
          )}
        >
          <ReceiptText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    case "cancelled":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-xs rounded-chip bg-danger-container px-sm py-0.5 text-label-sm text-on-danger-container",
            className,
          )}
        >
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
  }
}

export function WaitTimeBadge({
  createdAtIso,
  warnMinutes,
  urgentMinutes,
  nowMs,
  className,
}: {
  createdAtIso: string;
  warnMinutes: number;
  urgentMinutes: number;
  nowMs?: number;
  className?: string;
}) {
  const { severity, shortLabel, ariaLabel } = classifyWaitMinutes({
    createdAtIso,
    warnMinutes,
    urgentMinutes,
    nowMs,
  });

  if (severity === "urgent") {
    return (
      <span
        aria-label={ariaLabel}
        className={cn(
          "inline-flex items-center gap-xs rounded-chip bg-danger-container px-sm py-0.5 text-label-sm text-on-danger-container tabular-nums",
          className,
        )}
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{shortLabel}</span>
      </span>
    );
  }

  if (severity === "slow") {
    return (
      <span
        aria-label={ariaLabel}
        className={cn(
          "inline-flex items-center gap-xs rounded-chip bg-accent-container px-sm py-0.5 text-label-sm text-on-accent-container tabular-nums",
          className,
        )}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{shortLabel}</span>
      </span>
    );
  }

  return (
    <span
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-xs rounded-chip bg-surface-container px-sm py-0.5 text-label-sm text-on-surface-variant tabular-nums",
        className,
      )}
    >
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{shortLabel}</span>
    </span>
  );
}

