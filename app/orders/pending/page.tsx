import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { PaymentPendingClient } from "@/components/orders/PaymentPendingClient";
import { hasPermission } from "@/lib/auth/permissions";
import { requireActiveStaff } from "@/lib/auth/session";
import { getPaymentPendingOrdersData } from "@/lib/orders/queries";

export const metadata: Metadata = {
  title: "Payment Pending — Chicken Shop POS",
};

export default async function PaymentPendingPage() {
  const staff = await requireActiveStaff();
  const { orders, customers, settings, error } =
    await getPaymentPendingOrdersData(staff.storeId);

  const readyCount = orders.filter((o) => o.status === "ready").length;

  return (
    <AppShell
      staff={staff}
      title="Payment Pending"
      subtitle={`${readyCount} ready to pay`}
      backHref="/sell"
      backLabel="Back to sell"
    >
      <PaymentPendingClient
        initialOrders={orders}
        customers={customers}
        settings={settings}
        initialError={error}
        canDiscount={hasPermission(staff, "discount")}
      />
    </AppShell>
  );
}

