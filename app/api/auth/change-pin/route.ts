import { NextResponse } from "next/server";
import { hashPin, verifyPin } from "@/lib/auth/pin-crypto";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { changePinSchema } from "@/lib/auth/staff-validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

type StaffAuthRow = {
  staff_id: string;
  is_active: boolean;
  pin_hash: string | null;
  locked_until: string | null;
};

type PinFailureRow = {
  remaining_attempts: number;
  locked_until: string | null;
};

function serverErrorResponse() {
  return NextResponse.json(
    { error: "Could not update PIN. Try again.", code: "SERVER_ERROR" },
    { status: 500 },
  );
}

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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = changePinSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Enter a valid 4-digit PIN.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const admin = createAdminSupabaseClient();

  try {
    const { data: authData, error: authErr } = await admin.rpc(
      "admin_get_staff_auth",
      { p_phone: actor.phone },
    );

    if (authErr) {
      return serverErrorResponse();
    }

    const authRow = (Array.isArray(authData) ? authData[0] : authData) as
      | StaffAuthRow
      | undefined;

    if (!authRow || authRow.staff_id !== actor.id || !authRow.is_active) {
      return NextResponse.json(
        { error: "Account is no longer active.", code: "INACTIVE" },
        { status: 403 },
      );
    }

    if (authRow.locked_until && new Date(authRow.locked_until) > new Date()) {
      return NextResponse.json(
        {
          error: "Too many wrong PIN attempts. Try again later.",
          code: "RATE_LIMITED",
        },
        { status: 429 },
      );
    }

    if (!authRow.pin_hash) {
      return serverErrorResponse();
    }

    const isCurrentValid = await verifyPin(
      parsed.data.currentPin,
      authRow.pin_hash,
    );

    if (!isCurrentValid) {
      const { data: failData, error: failErr } = await admin.rpc(
        "admin_record_pin_failure",
        { p_staff_id: actor.id },
      );
      if (failErr) {
        return serverErrorResponse();
      }

      const failRow = (Array.isArray(failData) ? failData[0] : failData) as
        | PinFailureRow
        | undefined;

      if (failRow?.locked_until) {
        return NextResponse.json(
          {
            error: "Too many wrong PIN attempts. Try again later.",
            code: "RATE_LIMITED",
          },
          { status: 429 },
        );
      }

      return NextResponse.json(
        {
          error: "Current PIN is incorrect.",
          code: "INVALID_CURRENT_PIN",
        },
        { status: 401 },
      );
    }

    const newPinHash = await hashPin(parsed.data.newPin);

    const { error: upsertErr } = await admin.rpc("admin_upsert_staff_pin", {
      p_staff_id: actor.id,
      p_pin_hash: newPinHash,
    });
    if (upsertErr) {
      return serverErrorResponse();
    }

    const { error: resetErr } = await admin.rpc("admin_reset_pin_failures", {
      p_staff_id: actor.id,
    });
    if (resetErr) {
      return serverErrorResponse();
    }

    return NextResponse.json({ ok: true });
  } catch {
    return serverErrorResponse();
  }
}

