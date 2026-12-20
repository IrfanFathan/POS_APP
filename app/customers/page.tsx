import type { Metadata } from "next";
import { CustomersListClient } from "@/components/customers/CustomersListClient";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreCustomersList } from "@/lib/customers/queries";

export const metadata: Metadata = {
  title: "Customers — Chicken Shop POS",
};

type Props = {
  searchParams: Promise<{ add?: string }>;
};

export default async function CustomersPage({ searchParams }: Props) {
  const { staff, authorized } = await checkRouteAccess("customers");
  if (!authorized) {
    return (
      <AppShell staff={staff} title="Customers" subtitle={staff.storeName}>
        <NoPermission />
      </AppShell>
    );
  }

  const params = await searchParams;
  const { customers, error } = await getStoreCustomersList(staff.storeId);

  return (
    <AppShell staff={staff} title="Customers" subtitle={staff.storeName}>
      <CustomersListClient
        initialCustomers={customers}
        initialError={error}
        initialAddOpen={params.add === "1"}
      />
    </AppShell>
  );
}
