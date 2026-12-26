import type { Metadata } from "next";
import {
  APP_SHELL_DASHBOARD_WIDTH,
  AppShell,
} from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { ReportsClient } from "@/components/reports/ReportsClient";
import { checkRouteAccess } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getSalesReportData, getSalesTrendData } from "@/lib/reports/queries";
import { resolveIstDateRange } from "@/lib/reports/validation";

export const metadata: Metadata = {
  title: "Reports — Chicken Shop POS",
};

type Props = {
  searchParams: Promise<{
    range?: string;
    start?: string;
    end?: string;
    staffId?: string;
  }>;
};

export default async function ReportsPage({ searchParams }: Props) {
  const { staff, authorized } = await checkRouteAccess("reports");
  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Reports"
        subtitle={staff.storeName}
        containerClassName={APP_SHELL_DASHBOARD_WIDTH}
      >
        <NoPermission message="Ask the shop owner for report viewing permission." />
      </AppShell>
    );
  }

  const params = await searchParams;
  const resolved = resolveIstDateRange({
    range: params.range,
    start: params.start,
    end: params.end,
  });

  const validStaffId =
    params.staffId && uuidParamSchema.safeParse(params.staffId).success
      ? params.staffId
      : null;

  const [report, salesTrend] = await Promise.all([
    getSalesReportData({
      storeId: staff.storeId,
      startAtIso: resolved.startAtIso,
      endAtIso: resolved.endAtIso,
      staffId: validStaffId,
    }),
    getSalesTrendData({
      storeId: staff.storeId,
      range: resolved.range,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      startAtIso: resolved.startAtIso,
      endAtIso: resolved.endAtIso,
      staffId: validStaffId,
    }),
  ]);

  return (
    <AppShell
      staff={staff}
      title="Reports"
      subtitle={staff.storeName}
      containerClassName={APP_SHELL_DASHBOARD_WIDTH}
    >
      <ReportsClient
        initialReport={report}
        salesTrend={salesTrend}
        range={resolved.range}
        rangeLabel={resolved.label}
        startDate={resolved.startDate}
        endDate={resolved.endDate}
        selectedStaffId={validStaffId ?? "all"}
      />
    </AppShell>
  );
}
