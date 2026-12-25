import { NextResponse } from "next/server";
import { z } from "zod";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import {
  normalizeStaffPermissionsForRole,
  updateStaffSchema,
} from "@/lib/auth/staff-validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

type StaffRow = {
  id: string;
  store_id: string;
  name: string;
  phone: string;
  role: "owner" | "manager" | "cashier";
  can_edit_price: boolean;
  can_void: boolean;
  can_discount: boolean;
  can_view_reports: boolean;
  can_create_order: boolean;
  can_mark_ready: boolean;
  can_edit_order_weight: boolean;
  can_cancel_order: boolean;
  is_active: boolean;
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const { id } = await context.params;
  if (!idParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid staff ID.", code: "VALIDATION_ERROR" },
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
  if (actor.role !== "owner") {
    return NextResponse.json(
      { error: "Only store owners can update staff.", code: "FORBIDDEN" },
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

  const parsed = updateStaffSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check permissions.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: targetData, error: fetchErr } = await supabase
    .from("staff")
    .select(
      "id, store_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active",
    )
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "Could not load staff member. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const target = targetData as StaffRow | null;
  if (!target) {
    return NextResponse.json(
      { error: "Staff member not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  if (target.role === "owner" || target.id === actor.id) {
    return NextResponse.json(
      { error: "Owner permissions are locked on.", code: "OWNER_LOCKED" },
      { status: 400 },
    );
  }

  if (!target.is_active) {
    return NextResponse.json(
      { error: "Deactivated staff cannot be modified.", code: "STAFF_INACTIVE" },
      { status: 400 },
    );
  }

  const normalizedPerms = normalizeStaffPermissionsForRole(parsed.data.role, {
    canEditPrice: parsed.data.canEditPrice,
    canVoid: parsed.data.canVoid,
    canDiscount: parsed.data.canDiscount,
    canViewReports: parsed.data.canViewReports,
    canCreateOrder: parsed.data.canCreateOrder,
    canMarkReady: parsed.data.canMarkReady,
    canEditOrderWeight: parsed.data.canEditOrderWeight,
    canCancelOrder: parsed.data.canCancelOrder,
  });

  const { data: updatedData, error: updateErr } = await supabase
    .from("staff")
    .update({
      role: parsed.data.role,
      can_edit_price: normalizedPerms.canEditPrice,
      can_void: normalizedPerms.canVoid,
      can_discount: normalizedPerms.canDiscount,
      can_view_reports: normalizedPerms.canViewReports,
      can_create_order: normalizedPerms.canCreateOrder,
      can_mark_ready: normalizedPerms.canMarkReady,
      can_edit_order_weight: normalizedPerms.canEditOrderWeight,
      can_cancel_order: normalizedPerms.canCancelOrder,
    })
    .eq("id", target.id)
    .eq("store_id", actor.storeId)
    .select(
      "id, store_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active",
    )
    .single();

  if (updateErr || !updatedData) {
    return NextResponse.json(
      { error: "Could not save permissions. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const updated = updatedData as StaffRow;
  return NextResponse.json({
    staff: {
      id: updated.id,
      storeId: updated.store_id,
      name: updated.name,
      phone: updated.phone,
      role: updated.role,
      canEditPrice: updated.can_edit_price,
      canVoid: updated.can_void,
      canDiscount: updated.can_discount,
      canViewReports: updated.can_view_reports,
      canCreateOrder: updated.can_create_order,
      canMarkReady: updated.can_mark_ready,
      canEditOrderWeight: updated.can_edit_order_weight,
      canCancelOrder: updated.can_cancel_order,
      isActive: updated.is_active,
    },
  });
}

