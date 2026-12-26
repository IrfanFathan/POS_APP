import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { isStoreScopedImagePath } from "@/lib/catalog/image-pipeline";
import {
  createProductSchema,
  normalizeVariants,
} from "@/lib/catalog/validation";
import type { ProductUnit } from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type ProductRow = {
  id: string;
  category_id: string;
  name: string;
  unit: ProductUnit;
  price_paise: number;
  variants: unknown;
  image_path: string | null;
  pricing_basis: "final_weight" | "live_weight" | null;
  is_active: boolean;
  use_store_quick_defaults: boolean;
  quick_weights_g: number[] | null;
  quick_amounts_paise: number[] | null;
  quick_counts: number[] | null;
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

  if (
    (actor.role !== "owner" && actor.role !== "manager") ||
    !hasPermission(actor, "edit_price")
  ) {
    return NextResponse.json(
      {
        error: "Permission to edit prices is required to add products.",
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

  const parsed = createProductSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check product details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const imagePath = parsed.data.imagePath ?? null;
  if (imagePath && !isStoreScopedImagePath(imagePath, actor.storeId)) {
    return NextResponse.json(
      { error: "Invalid product image path.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();

  const { data: catCheck, error: catErr } = await supabase
    .from("categories")
    .select("id")
    .eq("id", parsed.data.categoryId)
    .eq("store_id", actor.storeId)
    .maybeSingle();

  if (catErr) {
    return NextResponse.json(
      { error: "Could not verify category. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }
  if (!catCheck) {
    return NextResponse.json(
      { error: "Selected category not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const variants = normalizeVariants(parsed.data.variants);
  const useStoreDefaults = parsed.data.useStoreQuickDefaults ?? true;
  const { data, error } = await supabase
    .from("products")
    .insert({
      store_id: actor.storeId,
      category_id: parsed.data.categoryId,
      name: parsed.data.name,
      unit: parsed.data.unit,
      price_paise: parsed.data.pricePaise,
      variants,
      image_path: imagePath,
      pricing_basis: parsed.data.pricingBasis ?? null,
      is_active: parsed.data.isActive,
      use_store_quick_defaults: useStoreDefaults,
      quick_weights_g: useStoreDefaults ? null : (parsed.data.quickWeightsG ?? null),
      quick_amounts_paise: useStoreDefaults
        ? null
        : (parsed.data.quickAmountsPaise ?? null),
      quick_counts: useStoreDefaults ? null : (parsed.data.quickCounts ?? null),
    })
    .select(
      "id, category_id, name, unit, price_paise, variants, image_path, pricing_basis, is_active, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
    )
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Could not add product. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = data as ProductRow;
  return NextResponse.json(
    {
      product: {
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        unit: row.unit,
        pricePaise: row.price_paise,
        variants: Array.isArray(row.variants) ? row.variants : [],
        imagePath: row.image_path,
        isActive: row.is_active,
        useStoreQuickDefaults: row.use_store_quick_defaults,
        quickWeightsG: row.quick_weights_g,
        quickAmountsPaise: row.quick_amounts_paise,
        quickCounts: row.quick_counts,
      },
    },
    { status: 201 },
  );
}

