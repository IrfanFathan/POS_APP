import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { uuidParamSchema } from "@/lib/customers/validation";
import { voidSaleSchema } from "@/lib/reports/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type VoidRpcRow = {
  sale_id: string;
  voided_at: string;
  voided_by: string;
  void_reason: string;
  reversed_due_paise: number;
  customer_balance_paise: number | string;
};

export async function POST(request: Request, context: RouteContext) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  if (!hasPermission(actor, "void")) {
    return NextResponse.json(
      { error: "You do not have permission to void sales.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid sale ID.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = voidSaleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Enter a void reason.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("void_sale", {
    p_sale_id: id,
    p_reason: parsed.data.reason,
  });

  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "You do not have permission to void sales.", code: "FORBIDDEN" },
        { status: 403 },
      );
    }
    if (error.code === "23503") {
      return NextResponse.json(
        { error: "Sale not found.", code: "NOT_FOUND" },
        { status: 404 },
      );
    }
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This sale is already voided.", code: "ALREADY_VOIDED" },
        { status: 409 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "Enter a valid void reason.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Could not void sale. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = (Array.isArray(data) ? data[0] : data) as VoidRpcRow | undefined;
  if (!row || !row.voided_at) {
    return NextResponse.json(
      { error: "Could not void sale. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    saleId: row.sale_id,
    voidedAt: row.voided_at,
    voidedBy: row.voided_by,
    voidReason: row.void_reason,
    reversedDuePaise: row.reversed_due_paise,
    customerBalancePaise: Number(row.customer_balance_paise ?? 0),
  });
}

