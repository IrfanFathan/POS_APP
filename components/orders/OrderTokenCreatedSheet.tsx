"use client";

import { ArrowRight, ChefHat, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { BottomSheet, Button } from "@/components/ui";
import { formatPaise } from "@/lib/format";

type Props = {
  isOpen: boolean;
  order: {
    id: string;
    tokenNumber: string;
    customerName: string;
    itemCount: number;
    totalPaise: number;
  } | null;
  onClose: () => void;
};

export function OrderTokenCreatedSheet({ isOpen, order, onClose }: Props) {
  if (!order) return null;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Order sent to butcher"
      subtitle="Payment pending until chicken is ready"
      footer={
        <div className="flex flex-col gap-sm">
          <Link
            href={`/orders/${order.id}`}
            onClick={onClose}
            className="inline-flex min-h-touch-min w-full items-center justify-center gap-xs rounded-button border border-outline bg-surface px-lg py-sm text-label-lg text-on-surface hover:bg-surface-container"
          >
            <span>View order details</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            onClick={onClose}
          >
            Back to Sell
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-md py-md text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-container text-on-success-container">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-xs">
          <span className="text-label-md text-on-surface-variant">
            Token number
          </span>
          <span className="text-display-lg text-primary tabular-nums">
            {order.tokenNumber}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-sm rounded-card border border-outline-variant bg-surface-container-low px-md py-sm text-body-md text-on-surface">
          <ChefHat className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="malayalam-text">{order.customerName}</span>
          <span aria-hidden="true">•</span>
          <span>
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </span>
          <span aria-hidden="true">•</span>
          <span className="font-semibold tabular-nums">
            {formatPaise(order.totalPaise)}
          </span>
        </div>
      </div>
    </BottomSheet>
  );
}

