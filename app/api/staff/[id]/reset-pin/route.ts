import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPin } from "@/lib/auth/pin-crypto";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { resetStaffPinSchema } from "@/lib/auth/staff-validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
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
      { error: "Only store owners can reset staff PINs.", code: "FORBIDDEN" },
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

  const parsed = resetStaffPinSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Enter a 4-digit PIN.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: target, error: fetchErr } = await supabase
    .from("staff")
    .select("id, role, is_active")
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "Could not load staff member. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if (!target) {
    return NextResponse.json(
      { error: "Staff member not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  if (target.role === "owner") {
    return NextResponse.json(
      {
        error: "Owners must change their own PIN from Profile.",
        code: "OWNER_PIN_PROTECTED",
      },
      { status: 400 },
    );
  }

  if (!target.is_active) {
    return NextResponse.json(
      { error: "Deactivated staff cannot reset PIN.", code: "STAFF_INACTIVE" },
      { status: 400 },
    );
  }

  const pinHash = await hashPin(parsed.data.pin);
  const admin = createAdminSupabaseClient();

  const { error: upsertErr } = await admin.rpc("admin_upsert_staff_pin", {
    p_staff_id: target.id,
    p_pin_hash: pinHash,
  });

  if (upsertErr) {
    return NextResponse.json(
      { error: "Could not reset PIN. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  // Also clear any prior PIN lockout state so the staff member can sign in cleanly
  const { error: resetErr } = await admin.rpc("admin_reset_pin_failures", {
    p_staff_id: target.id,
  });

  if (resetErr) {
    return NextResponse.json(
      { error: "Could not clear PIN lockout state. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}

