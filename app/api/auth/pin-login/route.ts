import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp } from "@/lib/auth/client-ip";
import { normalizeIndianPhone, phoneInputSchema, pinSchema } from "@/lib/auth/phone";
import { verifyPin } from "@/lib/auth/pin-crypto";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const loginBodySchema = z.object({
  phone: phoneInputSchema,
  pin: pinSchema,
});

// Constant-cost fallback hash so unknown-phone checks match real scrypt latency.
const DUMMY_PIN_HASH =
  "scrypt:00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

type StaffAuthRow = {
  staff_id: string;
  store_id: string;
  user_id: string;
  name: string;
  role: "owner" | "manager" | "cashier";
  is_active: boolean;
  pin_hash: string | null;
  failed_attempts: number;
  lockout_count: number;
  locked_until: string | null;
};

type FailureCountRow = {
  phone_ip_failures: number;
  ip_failures: number;
};

type PinFailureRow = {
  failed_attempts: number;
  remaining_attempts: number;
  locked_until: string | null;
};

function serverErrorResponse() {
  return NextResponse.json(
    { error: "Cannot reach server. Check your internet.", code: "SERVER_ERROR" },
    { status: 500 },
  );
}

export async function POST(request: Request) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Enter your phone number and 4-digit PIN.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = loginBodySchema.safeParse(rawBody);
  const normalizedPhone = parsed.success
    ? normalizeIndianPhone(parsed.data.phone)
    : null;

  if (!parsed.success || !normalizedPhone) {
    return NextResponse.json(
      {
        error: "Enter a valid 10-digit phone number and 4-digit PIN.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  const pin = parsed.data.pin;
  const clientIp = getClientIp(request);
  const ipKey = clientIp ?? `no-ip:${normalizedPhone}`;

  try {
    const admin = createAdminSupabaseClient();

    const { data: countsData, error: countsErr } = await admin.rpc(
      "admin_count_recent_auth_failures",
      {
        p_phone: normalizedPhone,
        p_ip: ipKey,
        p_phone_window_minutes: 15,
        p_ip_window_minutes: 60,
      },
    );

    if (countsErr) {
      return serverErrorResponse();
    }

    const counts = (Array.isArray(countsData) ? countsData[0] : countsData) as
      | FailureCountRow
      | undefined;

    if (
      (counts?.phone_ip_failures ?? 0) >= 5 ||
      (clientIp !== null && (counts?.ip_failures ?? 0) >= 15)
    ) {
      return NextResponse.json(
        {
          error: "Too many login attempts. Try again later.",
          code: "RATE_LIMITED",
        },
        { status: 429 },
      );
    }

    const { data: staffData, error: staffErr } = await admin.rpc(
      "admin_get_staff_auth",
      { p_phone: normalizedPhone },
    );

    if (staffErr) {
      return serverErrorResponse();
    }

    const staff = (Array.isArray(staffData) ? staffData[0] : staffData) as
      | StaffAuthRow
      | undefined;

    if (!staff || !staff.pin_hash) {
      await verifyPin(pin, DUMMY_PIN_HASH);
      const { error: recErr } = await admin.rpc("admin_record_auth_attempt", {
        p_phone: normalizedPhone,
        p_ip: ipKey,
        p_succeeded: false,
      });
      if (recErr) {
        return serverErrorResponse();
      }

      return NextResponse.json(
        { error: "Wrong phone or PIN.", code: "INVALID_CREDENTIALS" },
        { status: 401 },
      );
    }

    if (staff.locked_until && new Date(staff.locked_until) > new Date()) {
      const { error: recErr } = await admin.rpc("admin_record_auth_attempt", {
        p_phone: normalizedPhone,
        p_ip: ipKey,
        p_succeeded: false,
      });
      if (recErr) {
        return serverErrorResponse();
      }

      return NextResponse.json(
        {
          error: "Too many login attempts. Try again later.",
          code: "RATE_LIMITED",
        },
        { status: 429 },
      );
    }

    const isPinValid = await verifyPin(pin, staff.pin_hash);
    if (!isPinValid) {
      const { error: recErr } = await admin.rpc("admin_record_auth_attempt", {
        p_phone: normalizedPhone,
        p_ip: ipKey,
        p_succeeded: false,
      });
      if (recErr) {
        return serverErrorResponse();
      }

      const { data: failData, error: failErr } = await admin.rpc(
        "admin_record_pin_failure",
        { p_staff_id: staff.staff_id },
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
            error: "Too many login attempts. Try again later.",
            code: "RATE_LIMITED",
          },
          { status: 429 },
        );
      }

      return NextResponse.json(
        {
          error: "Wrong phone or PIN.",
          code: "INVALID_CREDENTIALS",
        },
        { status: 401 },
      );
    }

    // Re-verify lock & active status after scrypt to prevent parallel burst TOCTOU bypass
    const { data: recheckData, error: recheckErr } = await admin.rpc(
      "admin_get_staff_auth",
      { p_phone: normalizedPhone },
    );
    if (recheckErr) {
      return serverErrorResponse();
    }
    const latestStaff = (
      Array.isArray(recheckData) ? recheckData[0] : recheckData
    ) as StaffAuthRow | undefined;

    if (
      !latestStaff ||
      (latestStaff.locked_until &&
        new Date(latestStaff.locked_until) > new Date())
    ) {
      return NextResponse.json(
        {
          error: "Too many login attempts. Try again later.",
          code: "RATE_LIMITED",
        },
        { status: 429 },
      );
    }

    if (!latestStaff.is_active) {
      return NextResponse.json(
        {
          error: "Your account is turned off. Ask the owner",
          code: "INACTIVE",
        },
        { status: 403 },
      );
    }

    const { error: okAttemptErr } = await admin.rpc(
      "admin_record_auth_attempt",
      {
        p_phone: normalizedPhone,
        p_ip: ipKey,
        p_succeeded: true,
      },
    );
    if (okAttemptErr) {
      return serverErrorResponse();
    }

    const { error: resetErr } = await admin.rpc("admin_reset_pin_failures", {
      p_staff_id: latestStaff.staff_id,
    });
    if (resetErr) {
      return serverErrorResponse();
    }

    const { data: authUserResp, error: authUserErr } =
      await admin.auth.admin.getUserById(latestStaff.user_id);

    const email = authUserResp?.user?.email;
    if (authUserErr || !email) {
      return NextResponse.json(
        { error: "Cannot sign in right now. Please try again.", code: "AUTH_ERROR" },
        { status: 500 },
      );
    }

    const { data: linkData, error: linkErr } =
      await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkErr || !tokenHash) {
      return NextResponse.json(
        { error: "Cannot sign in right now. Please try again.", code: "AUTH_ERROR" },
        { status: 500 },
      );
    }

    const supabaseServer = await createServerSupabaseClient();
    const { error: verifyErr } = await supabaseServer.auth.verifyOtp({
      token_hash: tokenHash,
      type: "magiclink",
    });

    if (verifyErr) {
      return NextResponse.json(
        { error: "Cannot sign in right now. Please try again.", code: "AUTH_ERROR" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      staff: {
        id: latestStaff.staff_id,
        storeId: latestStaff.store_id,
        name: latestStaff.name,
        role: latestStaff.role,
      },
      redirectTo: "/sell",
    });
  } catch {
    return serverErrorResponse();
  }
}
