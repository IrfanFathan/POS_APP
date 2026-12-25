import { AppShell } from "@/components/layout/AppShell";
import { SellClient } from "@/components/sales/SellClient";
import { hasPermission } from "@/lib/auth/permissions";
import { requireActiveStaff } from "@/lib/auth/session";
import { getRepeatOrderForSell } from "@/lib/customers/queries";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getSellOrdersStripData } from "@/lib/orders/queries";
import { getSellScreenData } from "@/lib/sales/queries";

type Props = {
  searchParams: Promise<{ repeatSale?: string; customerId?: string }>;
};

export default async function SellPage({ searchParams }: Props) {
  const staff = await requireActiveStaff();
  const params = await searchParams;
  const [{ categories, products, customers, error }, ordersStrip] =
    await Promise.all([
      getSellScreenData(staff.storeId),
      getSellOrdersStripData(staff.storeId),
    ]);
  const canDiscount = hasPermission(staff, "discount");
  const canCreateOrder = hasPermission(staff, "create_order");

  let initialRepeatOrder = null;
  if (
    !error &&
    params.repeatSale &&
    params.customerId &&
    uuidParamSchema.safeParse(params.repeatSale).success &&
    uuidParamSchema.safeParse(params.customerId).success
  ) {
    const activeCustomerIds = new Set(customers.map((c) => c.id));
    initialRepeatOrder = await getRepeatOrderForSell(
      staff.storeId,
      params.repeatSale,
      params.customerId,
      products,
      activeCustomerIds,
    );
  }

  const sellKey = initialRepeatOrder
    ? `repeat:${initialRepeatOrder.saleId}:${initialRepeatOrder.customerId}`
    : "default";

  return (
    <AppShell
      staff={staff}
      title={staff.storeName}
      subtitle={`Counter • ${staff.name}`}
    >
      <SellClient
        key={sellKey}
        initialCategories={categories}
        initialProducts={products}
        initialCustomers={customers}
        initialError={error}
        canDiscount={canDiscount}
        canCreateOrder={canCreateOrder}
        initialOpenOrders={ordersStrip.orders}
        orderSettings={{
          warnMinutes: ordersStrip.settings.warnMinutes,
          urgentMinutes: ordersStrip.settings.urgentMinutes,
        }}
        storeBranding={{
          storeName: ordersStrip.settings.storeName,
          storeAddress: ordersStrip.settings.storeAddress,
          storePhone: ordersStrip.settings.storePhone,
          billHeader: ordersStrip.settings.billHeader,
          billFooter: ordersStrip.settings.billFooter,
          staffName: staff.name,
        }}
        initialRepeatOrder={initialRepeatOrder}
      />
    </AppShell>
  );
}
