import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ButcherQueueClient } from "@/components/orders/ButcherQueueClient";
import { hasPermission } from "@/lib/auth/permissions";
import { requireActiveStaff } from "@/lib/auth/session";
import { getOrdersQueueData } from "@/lib/orders/queries";

export const metadata: Metadata = {
  title: "Butcher Queue — Chicken Shop POS",
};

export default async function ButcherQueuePage() {
  const staff = await requireActiveStaff();
  const { orders, settings, error } = await getOrdersQueueData(staff.storeId);

  return (
    <AppShell
      staff={staff}
      title="Butcher Queue"
      subtitle={`${orders.length} active`}
      backHref="/sell"
      backLabel="Back to sell"
    >
      <ButcherQueueClient
        initialOrders={orders}
        settings={settings}
        initialError={error}
        canMarkReady={hasPermission(staff, "mark_order_ready")}
        canEditWeight={hasPermission(staff, "edit_order_weight")}
      />
    </AppShell>
  );
}

