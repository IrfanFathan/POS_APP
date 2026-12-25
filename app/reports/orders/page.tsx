import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { OrdersLogClient } from "@/components/reports/OrdersLogClient";
import { checkRouteAccess } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getOrdersLogData } from "@/lib/reports/queries";
import { resolveIstDateRange } from "@/lib/reports/validation";

export const metadata: Metadata = {
  title: "Orders Log — Chicken Shop POS",
};

type Props = {
  searchParams: Promise<{
    range?: string;
    start?: string;
    end?: string;
    staffId?: string;
  }>;
};

export default async function OrdersLogPage({ searchParams }: Props) {
  const { staff, authorized } = await checkRouteAccess("reports");
  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Orders Log"
        backHref="/reports"
        backLabel="Back to reports"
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

  const { orders, truncated, error } = await getOrdersLogData({
    storeId: staff.storeId,
    startAtIso: resolved.startAtIso,
    endAtIso: resolved.endAtIso,
    staffId: validStaffId,
  });

  const backParams = new URLSearchParams();
  backParams.set("range", resolved.range);
  if (resolved.range === "custom") {
    backParams.set("start", resolved.startDate);
    backParams.set("end", resolved.endDate);
  }
  if (validStaffId) backParams.set("staffId", validStaffId);

  return (
    <AppShell
      staff={staff}
      title="Orders Log"
      subtitle={resolved.label}
      backHref={`/reports?${backParams.toString()}`}
      backLabel="Back to reports"
    >
      <OrdersLogClient
        initialOrders={orders}
        truncated={truncated}
        initialError={error}
      />
    </AppShell>
  );
}

