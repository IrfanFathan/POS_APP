import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp } from "@/lib/auth/client-ip";
import {
  normalizeIndianPhone,
  phoneInputSchema,
  pinSchema,
} from "@/lib/auth/phone";
import { hashPin } from "@/lib/auth/pin-crypto";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const signupBodySchema = z.object({
  ownerName: z.string().trim().min(1, "Enter owner name.").max(80),
  ownerPhone: phoneInputSchema,
  pin: pinSchema,
  storeName: z.string().trim().min(1, "Enter store name.").max(100),
  address: z.string().trim().max(240).default(""),
  storePhone: z.string().trim().max(24).optional(),
});

type CreatedStoreRow = {
  store_id: string;
  staff_id: string;
};

async function cleanupFailedSignup(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  userId: string,
  storeId: string | null,
): Promise<void> {
  if (storeId) {
    try {
      await admin.from("staff").delete().eq("store_id", storeId);
    } catch {
      // Best-effort isolated cleanup
    }
    try {
      await admin.from("stores").delete().eq("id", storeId);
    } catch {
      // Best-effort isolated cleanup
    }
  }
  try {
    await admin.auth.admin.deleteUser(userId);
  } catch {
    // Best-effort isolated cleanup
  }
}

export async function POST(request: Request) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid signup request.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = signupBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check your details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const normalizedOwnerPhone = normalizeIndianPhone(parsed.data.ownerPhone);
  if (!normalizedOwnerPhone) {
    return NextResponse.json(
      {
        error: "Enter a valid 10-digit owner phone number.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  const rawStorePhone = parsed.data.storePhone?.trim();
  const normalizedStorePhone = rawStorePhone
    ? normalizeIndianPhone(rawStorePhone)
    : normalizedOwnerPhone;

  if (!normalizedStorePhone) {
    return NextResponse.json(
      { error: "Enter a valid 10-digit store phone number.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const clientIp = getClientIp(request);
  const ipKey = clientIp ?? `no-ip:signup:${normalizedOwnerPhone}`;

  let admin: ReturnType<typeof createAdminSupabaseClient>;
  try {
    admin = createAdminSupabaseClient();
  } catch (err) {
    console.error("[owner-signup] admin client init failed", {
      message: err instanceof Error ? err.message : "unknown_config_error",
    });
    return NextResponse.json(
      {
        error: "Server configuration error. Please try again shortly.",
        code: "SERVER_MISCONFIGURED",
      },
      { status: 503 },
    );
  }

  function isUpstreamAuthFailure(err: {
    message?: string;
    code?: string;
    status?: number;
  } | null): boolean {
    if (!err) return false;
    if (err.status === 401 || err.code === "UNAUTHORIZED_INVALID_API_KEY") {
      return true;
    }
    return typeof err.message === "string" && /invalid api key/i.test(err.message);
  }

  function buildStepErrorResponse(
    step: string,
    err: { message?: string; code?: string; status?: number } | null,
    fallbackMessage = "Could not create store. Try again.",
    fallbackCode = "SERVER_ERROR",
  ) {
    console.error("[owner-signup] step failed", {
      step,
      code: err?.code ?? null,
      status: err?.status ?? null,
    });
    if (isUpstreamAuthFailure(err)) {
      return NextResponse.json(
        {
          error: "Server configuration error. Please try again shortly.",
          code: "SERVER_MISCONFIGURED",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: fallbackMessage, code: fallbackCode },
      { status: 500 },
    );
  }

  try {
    const { data: attemptCount, error: countErr } = await admin.rpc(
      "admin_count_recent_signup_attempts",
      {
        p_ip: ipKey,
        p_window_minutes: 60,
      },
    );
    if (countErr) {
      return buildStepErrorResponse("count_signup_attempts", countErr);
    }

    if ((typeof attemptCount === "number" ? attemptCount : 0) >= 5) {
      return NextResponse.json(
        { error: "Too many signup attempts. Try again later.", code: "RATE_LIMITED" },
        { status: 429 },
      );
    }

    const { error: recordErr } = await admin.rpc("admin_record_auth_attempt", {
      p_phone: `signup:${normalizedOwnerPhone}`,
      p_ip: ipKey,
      p_succeeded: false,
    });
    if (recordErr) {
      return buildStepErrorResponse("record_auth_attempt", recordErr);
    }

    const { data: existingData, error: existingErr } = await admin.rpc(
      "admin_get_staff_auth",
      { p_phone: normalizedOwnerPhone },
    );
    if (existingErr) {
      return buildStepErrorResponse("check_existing_staff", existingErr);
    }

    const existing = Array.isArray(existingData) ? existingData[0] : existingData;
    if (existing) {
      return NextResponse.json(
        {
          error: "Could not create account with these details. Try logging in.",
          code: "PHONE_EXISTS",
        },
        { status: 409 },
      );
    }

    // Compute scrypt hash before mutating Auth/DB state
    const pinHash = await hashPin(parsed.data.pin);
    const internalEmail = `staff-${crypto.randomUUID()}@pos.internal`;

    const { data: createdAuth, error: createAuthErr } =
      await admin.auth.admin.createUser({
        email: internalEmail,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.ownerName },
      });

    const userId = createdAuth?.user?.id;
    if (createAuthErr || !userId) {
      return buildStepErrorResponse(
        "create_auth_user",
        createAuthErr,
        "Could not create owner account. Try again.",
        "AUTH_ERROR",
      );
    }

    let createdStoreId: string | null = null;
    try {
      const { data: createdData, error: rpcErr } = await admin.rpc(
        "admin_create_store_with_owner",
        {
          p_user_id: userId,
          p_owner_name: parsed.data.ownerName,
          p_owner_phone: normalizedOwnerPhone,
          p_pin_hash: pinHash,
          p_store_name: parsed.data.storeName,
          p_address: parsed.data.address,
          p_store_phone: normalizedStorePhone,
        },
      );

      if (rpcErr) {
        if (rpcErr.code === "23505") {
          await cleanupFailedSignup(admin, userId, null);
          return NextResponse.json(
            {
              error: "Could not create account with these details. Try logging in.",
              code: "PHONE_EXISTS",
            },
            { status: 409 },
          );
        }
        console.error("[owner-signup] atomic_signup_failed", {
          code: rpcErr.code ?? null,
        });
        throw new Error("atomic_signup_failed");
      }

      const createdRow = (
        Array.isArray(createdData) ? createdData[0] : createdData
      ) as CreatedStoreRow | undefined;

      if (!createdRow?.store_id || !createdRow?.staff_id) {
        throw new Error("atomic_signup_missing_ids");
      }

      createdStoreId = createdRow.store_id;

      const { data: linkData, error: linkErr } =
        await admin.auth.admin.generateLink({
          type: "magiclink",
          email: internalEmail,
        });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        console.error("[owner-signup] session_link_failed", {
          code: linkErr?.code ?? null,
          status: linkErr?.status ?? null,
        });
        throw new Error("session_link_failed");
      }

      const supabaseServer = await createServerSupabaseClient();
      const { error: verifyErr } = await supabaseServer.auth.verifyOtp({
        token_hash: tokenHash,
        type: "magiclink",
      });

      if (verifyErr) {
        console.error("[owner-signup] session_verify_failed", {
          code: verifyErr.code ?? null,
          status: verifyErr.status ?? null,
        });
        throw new Error("session_verify_failed");
      }

      return NextResponse.json(
        {
          storeId: createdRow.store_id,
          staffId: createdRow.staff_id,
          role: "owner",
        },
        { status: 201 },
      );
    } catch (err) {
      console.error("[owner-signup] rollback triggered", {
        reason: err instanceof Error ? err.message : "unknown_error",
      });
      await cleanupFailedSignup(admin, userId, createdStoreId);
      return NextResponse.json(
        { error: "Could not create store. Try again.", code: "SERVER_ERROR" },
        { status: 500 },
      );
    }
  } catch (err) {
    console.error("[owner-signup] unexpected failure", {
      reason: err instanceof Error ? err.message : "unknown_error",
    });
    return NextResponse.json(
      { error: "Could not create store. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }
}
