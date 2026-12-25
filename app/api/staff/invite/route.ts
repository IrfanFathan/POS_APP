import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { hashPin } from "@/lib/auth/pin-crypto";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import {
  inviteStaffSchema,
  normalizeStaffPermissionsForRole,
} from "@/lib/auth/staff-validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

type CreatedStaffRow = {
  staff_id: string;
  store_id: string;
  user_id: string;
  name: string;
  phone: string;
  role: "manager" | "cashier";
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

export async function POST(request: Request) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }
  if (actor.role !== "owner") {
    return NextResponse.json(
      { error: "Only store owners can invite staff.", code: "FORBIDDEN" },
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

  const parsed = inviteStaffSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check staff details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return NextResponse.json(
      { error: "Enter a valid 10-digit phone number.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const admin = createAdminSupabaseClient();

  try {
    const { data: existingData, error: existingErr } = await admin.rpc(
      "admin_get_staff_auth",
      { p_phone: normalizedPhone },
    );
    if (existingErr) {
      return NextResponse.json(
        { error: "Could not invite staff. Try again.", code: "SERVER_ERROR" },
        { status: 500 },
      );
    }

    const existing = Array.isArray(existingData) ? existingData[0] : existingData;
    if (existing) {
      return NextResponse.json(
        {
          error: "This phone number is already registered.",
          code: "PHONE_EXISTS",
        },
        { status: 409 },
      );
    }

    const pinHash = await hashPin(parsed.data.pin);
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

    const internalEmail = `staff-${crypto.randomUUID()}@pos.internal`;
    const { data: createdAuth, error: authErr } =
      await admin.auth.admin.createUser({
        email: internalEmail,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.name },
      });

    const userId = createdAuth?.user?.id;
    if (authErr || !userId) {
      return NextResponse.json(
        { error: "Could not create staff login. Try again.", code: "AUTH_ERROR" },
        { status: 500 },
      );
    }

    try {
      const { data: createdData, error: rpcErr } = await admin.rpc(
        "admin_create_staff_with_pin",
        {
          p_store_id: actor.storeId,
          p_user_id: userId,
          p_name: parsed.data.name,
          p_phone: normalizedPhone,
          p_role: parsed.data.role,
          p_pin_hash: pinHash,
          p_can_edit_price: normalizedPerms.canEditPrice,
          p_can_void: normalizedPerms.canVoid,
          p_can_discount: normalizedPerms.canDiscount,
          p_can_view_reports: normalizedPerms.canViewReports,
          p_can_create_order: normalizedPerms.canCreateOrder,
          p_can_mark_ready: normalizedPerms.canMarkReady,
          p_can_edit_order_weight: normalizedPerms.canEditOrderWeight,
          p_can_cancel_order: normalizedPerms.canCancelOrder,
        },
      );

      if (rpcErr) {
        try {
          await admin.auth.admin.deleteUser(userId);
        } catch {
          // Best-effort rollback of orphan auth user
        }
        if (rpcErr.code === "23505") {
          return NextResponse.json(
            {
              error: "This phone number is already registered.",
              code: "PHONE_EXISTS",
            },
            { status: 409 },
          );
        }
        return NextResponse.json(
          { error: "Could not save staff member. Try again.", code: "SERVER_ERROR" },
          { status: 500 },
        );
      }

      const row = (
        Array.isArray(createdData) ? createdData[0] : createdData
      ) as CreatedStaffRow | undefined;

      if (!row?.staff_id) {
        try {
          await admin.auth.admin.deleteUser(userId);
        } catch {
          // Best-effort rollback
        }
        return NextResponse.json(
          { error: "Could not save staff member. Try again.", code: "SERVER_ERROR" },
          { status: 500 },
        );
      }

      return NextResponse.json(
        {
          staff: {
            id: row.staff_id,
            storeId: row.store_id,
            name: row.name,
            phone: row.phone,
            role: row.role,
            canEditPrice: row.can_edit_price,
            canVoid: row.can_void,
            canDiscount: row.can_discount,
            canViewReports: row.can_view_reports,
            canCreateOrder: row.can_create_order,
            canMarkReady: row.can_mark_ready,
            canEditOrderWeight: row.can_edit_order_weight,
            canCancelOrder: row.can_cancel_order,
            isActive: row.is_active,
          },
        },
        { status: 201 },
      );
    } catch {
      try {
        await admin.auth.admin.deleteUser(userId);
      } catch {
        // Best-effort rollback
      }
      return NextResponse.json(
        { error: "Could not invite staff. Try again.", code: "SERVER_ERROR" },
        { status: 500 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Could not invite staff. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }
}

