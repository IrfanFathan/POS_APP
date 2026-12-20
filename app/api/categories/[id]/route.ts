import { NextResponse } from "next/server";
import { z } from "zod";
import {
  validateJsonPostOrigin,
  validateSameOriginRequest,
} from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { updateCategorySchema } from "@/lib/catalog/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

type CategoryRow = {
  id: string;
  name: string;
  sort_order: number;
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
      { error: "Invalid category ID.", code: "VALIDATION_ERROR" },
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
  if (actor.role !== "owner" && actor.role !== "manager") {
    return NextResponse.json(
      { error: "Only owners or managers can edit categories.", code: "FORBIDDEN" },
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

  const parsed = updateCategorySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check category details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const payload: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) payload.name = parsed.data.name;
  if (parsed.data.isActive !== undefined) payload.is_active = parsed.data.isActive;
  if (parsed.data.sortOrder !== undefined) {
    payload.sort_order = parsed.data.sortOrder;
  }

  if (Object.keys(payload).length === 0) {
    return NextResponse.json(
      { error: "No changes provided.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("categories")
    .update(payload)
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .select("id, name, sort_order, is_active")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "A category with this name already exists.", code: "DUPLICATE" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not save category. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Category not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const row = data as CategoryRow;
  return NextResponse.json({
    category: {
      id: row.id,
      name: row.name,
      sortOrder: row.sort_order,
      isActive: row.is_active,
    },
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originErr = validateSameOriginRequest(request);
  if (originErr) return originErr;

  const { id } = await context.params;
  if (!idParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid category ID.", code: "VALIDATION_ERROR" },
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
  if (actor.role !== "owner" && actor.role !== "manager") {
    return NextResponse.json(
      { error: "Only owners or managers can delete categories.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const supabase = await createServerSupabaseClient();

  const { count, error: countErr } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("store_id", actor.storeId)
    .eq("category_id", id);

  if (countErr) {
    return NextResponse.json(
      { error: "Could not check category products. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      {
        error: "Move or remove products in this category before deleting it.",
        code: "CATEGORY_HAS_PRODUCTS",
      },
      { status: 409 },
    );
  }

  const { data: deleted, error: deleteErr } = await supabase
    .from("categories")
    .delete()
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .select("id")
    .maybeSingle();

  if (deleteErr) {
    if (deleteErr.code === "23503") {
      return NextResponse.json(
        {
          error: "Move or remove products in this category before deleting it.",
          code: "CATEGORY_HAS_PRODUCTS",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not delete category. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if (!deleted) {
    return NextResponse.json(
      { error: "Category not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true });
}

