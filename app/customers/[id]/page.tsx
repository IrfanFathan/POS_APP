import type { Metadata } from "next";
import { z } from "zod";
import { CustomerDetailClient } from "@/components/customers/CustomerDetailClient";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { EmptyState } from "@/components/ui";
import { checkRouteAccess } from "@/lib/auth/session";
import { getCustomerDetail } from "@/lib/customers/queries";
import { formatDisplayPhone } from "@/lib/customers/validation";

export const metadata: Metadata = {
  title: "Customer — Chicken Shop POS",
};

const uuidSchema = z.uuid();

type Props = {
  params: Promise<{ id: string }>;
};

export default async function CustomerDetailPage({ params }: Props) {
  const { staff, authorized } = await checkRouteAccess("customers");
  const { id } = await params;

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Customer"
        backHref="/customers"
        backLabel="Back to customers"
      >
        <NoPermission />
      </AppShell>
    );
  }

  if (!uuidSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Customer"
        backHref="/customers"
        backLabel="Back to customers"
      >
        <EmptyState
          title="Invalid customer"
          description="The customer link is invalid."
        />
      </AppShell>
    );
  }

  const data = await getCustomerDetail(staff.storeId, id);
  const subtitle = data.customer?.phone
    ? (formatDisplayPhone(data.customer.phone) ?? data.customer.phone)
    : undefined;

  return (
    <AppShell
      staff={staff}
      title={data.customer?.name ?? "Customer"}
      subtitle={subtitle}
      backHref="/customers"
      backLabel="Back to customers"
    >
      <CustomerDetailClient
        initialData={data}
        currentStaffName={staff.name}
      />
    </AppShell>
  );
}

