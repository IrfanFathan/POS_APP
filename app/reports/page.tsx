import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { EmptyState } from "@/components/ui";
import { checkRouteAccess } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Reports — Chicken Shop POS",
};

export default async function ReportsPage() {
  const { staff, authorized } = await checkRouteAccess("reports");

  return (
    <AppShell staff={staff} title="Reports" subtitle={staff.storeName}>
      {!authorized ? (
        <NoPermission message="Ask the shop owner for report viewing permission." />
      ) : (
        <EmptyState
          title="Sales reports coming in Phase 6"
          description="Daily totals, payment breakdown, top items, and sales log will appear here."
        />
      )}
    </AppShell>
  );
}

