import { NextResponse } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { mapOrderRpcError } from "@/lib/orders/api-errors";
import { getOrderDetailData } from "@/lib/orders/queries";
import { updateOrderDetailsSchema } from "@/lib/orders/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!idParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid order ID.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  const detail = await getOrderDetailData(actor.storeId, id);
  if (detail.error) {
    return NextResponse.json(
      { error: detail.error, code: "SERVER_ERROR" },
      { status: 500 },
    );
  }
  if (detail.notFound || !detail.order) {
    return NextResponse.json(
      { error: "Order not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    order: detail.order,
    events: detail.events,
    settings: detail.settings,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const { id } = await context.params;
  if (!idParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid order ID.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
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

  const parsed = updateOrderDetailsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Check order details.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  if (
    parsed.data.discountPaise !== undefined &&
    parsed.data.discountPaise > 0 &&
    !hasPermission(actor, "discount")
  ) {
    return NextResponse.json(
      {
        error: "Ask the owner for discount permission.",
        code: "DISCOUNT_PERMISSION_REQUIRED",
      },
      { status: 403 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("update_order_details", {
    p_order_id: id,
    p_expected_version: parsed.data.expectedVersion,
    p_customer_id: parsed.data.customerId,
    p_notes: parsed.data.notes,
    p_discount_paise: parsed.data.discountPaise ?? null,
  });

  if (error) {
    return mapOrderRpcError(error);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ order: row });
}

