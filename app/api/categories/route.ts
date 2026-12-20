import { NextResponse } from "next/server";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { createCategorySchema } from "@/lib/catalog/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type CategoryRow = {
  id: string;
  name: string;
  sort_order: number;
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
  if (actor.role !== "owner" && actor.role !== "manager") {
    return NextResponse.json(
      { error: "Only owners or managers can add categories.", code: "FORBIDDEN" },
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

  const parsed = createCategorySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check category details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();

  const { data: existingRows, error: countErr } = await supabase
    .from("categories")
    .select("sort_order")
    .eq("store_id", actor.storeId)
    .order("sort_order", { ascending: false })
    .limit(1);

  if (countErr) {
    return NextResponse.json(
      { error: "Could not add category. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const maxSort = (existingRows?.[0] as { sort_order?: number } | undefined)
    ?.sort_order;
  const nextSortOrder = typeof maxSort === "number" ? maxSort + 1 : 0;

  const { data, error } = await supabase
    .from("categories")
    .insert({
      store_id: actor.storeId,
      name: parsed.data.name,
      sort_order: nextSortOrder,
      is_active: parsed.data.isActive,
    })
    .select("id, name, sort_order, is_active")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "A category with this name already exists.", code: "DUPLICATE" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not add category. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = data as CategoryRow;
  return NextResponse.json(
    {
      category: {
        id: row.id,
        name: row.name,
        sortOrder: row.sort_order,
        isActive: row.is_active,
        productCount: 0,
      },
    },
    { status: 201 },
  );
}

