import { NextResponse } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { mapOrderRpcError } from "@/lib/orders/api-errors";
import { transitionOrderStatusSchema } from "@/lib/orders/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

export async function POST(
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

  if (!hasPermission(actor, "mark_order_ready")) {
    return NextResponse.json(
      {
        error: "You do not have permission to update preparation status.",
        code: "FORBIDDEN",
      },
      { status: 403 },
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

  const parsed = transitionOrderStatusSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Check status update.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("transition_order_status", {
    p_order_id: id,
    p_expected_version: parsed.data.expectedVersion,
    p_to_status: parsed.data.toStatus,
  });

  if (error) {
    return mapOrderRpcError(error);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ order: row });
}

