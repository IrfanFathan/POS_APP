import { NextResponse } from "next/server";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { reorderCategoriesSchema } from "@/lib/catalog/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
  if (actor.role !== "owner" && actor.role !== "manager") {
    return NextResponse.json(
      {
        error: "Only owners or managers can reorder categories.",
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

  const parsed = reorderCategoriesSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid category order.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const uniqueIds = Array.from(new Set(parsed.data.orderedIds));

  // Verify every ID belongs to this store before writing
  const { data: existing, error: fetchErr } = await supabase
    .from("categories")
    .select("id")
    .eq("store_id", actor.storeId)
    .in("id", uniqueIds);

  if (fetchErr) {
    return NextResponse.json(
      { error: "Could not reorder categories. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if (!existing || existing.length !== uniqueIds.length) {
    return NextResponse.json(
      { error: "One or more categories were not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const updates = uniqueIds.map((categoryId, index) =>
    supabase
      .from("categories")
      .update({ sort_order: index })
      .eq("id", categoryId)
      .eq("store_id", actor.storeId),
  );

  const results = await Promise.all(updates);
  if (results.some((res) => res.error)) {
    return NextResponse.json(
      { error: "Could not save category order. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}

