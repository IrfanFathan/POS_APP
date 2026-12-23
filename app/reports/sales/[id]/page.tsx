import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { SaleDetailClient } from "@/components/reports/SaleDetailClient";
import { EmptyState } from "@/components/ui";
import { hasPermission } from "@/lib/auth/permissions";
import { checkRouteAccess } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getSaleDetailData } from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "Bill Detail — Chicken Shop POS",
};

type Props = {
  params: Promise<{ id: string }>;
};

export default async function SaleDetailPage({ params }: Props) {
  const { staff, authorized } = await checkRouteAccess("reports");
  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Bill Detail"
        backHref="/reports/sales"
        backLabel="Back to sales log"
      >
        <NoPermission message="Ask the shop owner for report viewing permission." />
      </AppShell>
    );
  }

  const { id } = await params;
  if (!uuidParamSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Bill Detail"
        backHref="/reports/sales"
        backLabel="Back to sales log"
      >
        <EmptyState
          title="Invalid bill link"
          description="This bill link is invalid."
          action={
            <Link
              href="/reports/sales"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl text-label-lg text-on-primary"
            >
              Back to sales log
            </Link>
          }
        />
      </AppShell>
    );
  }

  const data = await getSaleDetailData(staff.storeId, id);
  const canVoid = hasPermission(staff, "void");

  return (
    <AppShell
      staff={staff}
      title={data.sale ? `Bill ${data.sale.billNumber}` : "Bill Detail"}
      backHref="/reports/sales"
      backLabel="Back to sales log"
    >
      <SaleDetailClient
        initialData={data}
        canVoid={canVoid}
        currentStaffName={staff.name}
        serverNowIso={new Date().toISOString()}
      />
    </AppShell>
  );
}
