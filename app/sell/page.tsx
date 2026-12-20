import { z } from "zod";
import { AppShell } from "@/components/layout/AppShell";
import { SellClient } from "@/components/sales/SellClient";
import { hasPermission } from "@/lib/auth/permissions";
import { requireActiveStaff } from "@/lib/auth/session";
import { getRepeatOrderForSell } from "@/lib/customers/queries";
import { getSellScreenData } from "@/lib/sales/queries";

const uuidSchema = z.uuid();

type Props = {
  searchParams: Promise<{ repeatSale?: string; customerId?: string }>;
};

export default async function SellPage({ searchParams }: Props) {
  const staff = await requireActiveStaff();
  const params = await searchParams;
  const { categories, products, customers, error } = await getSellScreenData(
    staff.storeId,
  );
  const canDiscount = hasPermission(staff, "discount");

  let initialRepeatOrder = null;
  if (
    !error &&
    params.repeatSale &&
    params.customerId &&
    uuidSchema.safeParse(params.repeatSale).success &&
    uuidSchema.safeParse(params.customerId).success
  ) {
    initialRepeatOrder = await getRepeatOrderForSell(
      staff.storeId,
      params.repeatSale,
      params.customerId,
      products,
    );
  }

  return (
    <AppShell
      staff={staff}
      title={staff.storeName}
      subtitle={`Counter • ${staff.name}`}
    >
      <SellClient
        initialCategories={categories}
        initialProducts={products}
        initialCustomers={customers}
        initialError={error}
        canDiscount={canDiscount}
        initialRepeatOrder={initialRepeatOrder}
      />
    </AppShell>
  );
}
