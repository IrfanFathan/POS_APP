import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { getActiveStaffContext } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { getSalesForCsvExport } from "@/lib/reports/queries";
import { buildSalesCsv, resolveIstDateRange } from "@/lib/reports/validation";

export async function GET(request: Request) {
  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  if (!hasPermission(actor, "view_reports")) {
    return NextResponse.json(
      { error: "Report permission required.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const rangeParam = url.searchParams.get("range") ?? "today";
  const startParam = url.searchParams.get("start") ?? undefined;
  const endParam = url.searchParams.get("end") ?? undefined;
  const rawStaffId = url.searchParams.get("staffId");

  let staffId: string | null = null;
  if (rawStaffId && rawStaffId !== "all") {
    if (!uuidParamSchema.safeParse(rawStaffId).success) {
      return NextResponse.json(
        { error: "Invalid staff filter.", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }
    staffId = rawStaffId;
  }

  const resolved = resolveIstDateRange({
    range: rangeParam,
    start: startParam,
    end: endParam,
  });

  const { rows, truncated, error } = await getSalesForCsvExport({
    storeId: actor.storeId,
    startAtIso: resolved.startAtIso,
    endAtIso: resolved.endAtIso,
    staffId,
  });

  if (error) {
    return NextResponse.json(
      { error: "Could not export report. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const csv = buildSalesCsv(rows);
  const fileName = `sales-report-${resolved.startDate}-to-${resolved.endDate}.csv`;

  const headers: Record<string, string> = {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="${fileName}"`,
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  };
  if (truncated) {
    headers["x-export-truncated"] = "true";
  }

  return new NextResponse(csv, {
    status: 200,
    headers,
  });
}

