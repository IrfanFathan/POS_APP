import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { OrderDetailClient } from "@/components/orders/OrderDetailClient";
import { canCancelAfterPrep, hasPermission } from "@/lib/auth/permissions";
import { requireActiveStaff } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getOrderDetailData } from "@/lib/orders/queries";

export const metadata: Metadata = {
  title: "Order Details — Chicken Shop POS",
};

type Props = {
  params: Promise<{ id: string }>;
};

export default async function OrderDetailPage({ params }: Props) {
  const staff = await requireActiveStaff();
  const { id } = await params;

  if (!uuidParamSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Order Details"
        backHref="/orders/pending"
        backLabel="Back to orders"
      >
        <OrderDetailClient
          initialOrder={null}
          initialEvents={[]}
          customers={[]}
          settings={{
            storeName: staff.storeName,
            timezone: "Asia/Kolkata",
            defaultPricingBasis: "final_weight",
            warnMinutes: 10,
            urgentMinutes: 20,
            whatsappReadyTemplate: "",
          }}
          notFound
          initialError={null}
          canMarkReady={false}
          canEditWeight={false}
          canCancelNew={false}
          canCancelPostPrep={false}
          canDiscount={false}
        />
      </AppShell>
    );
  }

  const { order, events, customers, settings, notFound, error } =
    await getOrderDetailData(staff.storeId, id);

  return (
    <AppShell
      staff={staff}
      title={order ? `Order ${order.tokenNumber}` : "Order Details"}
      subtitle={order ? order.customerName : undefined}
      backHref="/orders/pending"
      backLabel="Back to orders"
    >
      <OrderDetailClient
        initialOrder={order}
        initialEvents={events}
        customers={customers}
        settings={settings}
        notFound={notFound}
        initialError={error}
        canMarkReady={hasPermission(staff, "mark_order_ready")}
        canEditWeight={hasPermission(staff, "edit_order_weight")}
        canCancelNew={hasPermission(staff, "cancel_order")}
        canCancelPostPrep={canCancelAfterPrep(staff)}
        canDiscount={hasPermission(staff, "discount")}
      />
    </AppShell>
  );
}

