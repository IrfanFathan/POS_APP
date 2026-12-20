import { NextResponse } from "next/server";
import { z } from "zod";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

type TargetStaffRow = {
  id: string;
  store_id: string;
  user_id: string;
  name: string;
  role: "owner" | "manager" | "cashier";
  is_active: boolean;
};

async function compensateAuthUnban(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  userId: string,
): Promise<void> {
  try {
    const { error: unbanErr } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: "none",
    });
    if (unbanErr) {
      console.error("Failed to compensate auth ban rollback:", unbanErr.message);
    }
  } catch (err) {
    console.error("Exception during auth ban rollback:", err);
  }
}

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
      { error: "Only store owners can deactivate staff.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: targetData, error: fetchErr } = await supabase
    .from("staff")
    .select("id, store_id, user_id, name, role, is_active")
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "Could not load staff member. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const target = targetData as TargetStaffRow | null;
  if (!target) {
    return NextResponse.json(
      { error: "Staff member not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  if (target.role === "owner" || target.id === actor.id) {
    return NextResponse.json(
      { error: "Store owners cannot be deactivated.", code: "OWNER_PROTECTED" },
      { status: 400 },
    );
  }

  if (!target.is_active) {
    return NextResponse.json(
      { error: "Staff member is already inactive.", code: "ALREADY_INACTIVE" },
      { status: 400 },
    );
  }

  const admin = createAdminSupabaseClient();

  // Revoke active Auth sessions first so access drops immediately across devices
  const { error: banErr } = await admin.auth.admin.updateUserById(
    target.user_id,
    { ban_duration: "876000h" },
  );

  if (banErr) {
    return NextResponse.json(
      { error: "Could not log out staff session. Try again.", code: "AUTH_ERROR" },
      { status: 500 },
    );
  }

  // Soft-deactivate staff row while keeping all historical sales and ledger records intact.
  // Chain .select("id").single() so a 0-row RLS/filter miss cannot cause silent Auth/DB drift.
  const { data: updatedRow, error: updateErr } = await supabase
    .from("staff")
    .update({ is_active: false })
    .eq("id", target.id)
    .eq("store_id", actor.storeId)
    .eq("is_active", true)
    .neq("role", "owner")
    .neq("id", actor.id)
    .select("id")
    .single();

  if (updateErr || !updatedRow) {
    await compensateAuthUnban(admin, target.user_id);

    return NextResponse.json(
      { error: "Could not deactivate staff. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    staff: {
      id: target.id,
      isActive: false,
    },
  });
}
