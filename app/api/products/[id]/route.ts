import { NextResponse } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import {
  isStoreScopedImagePath,
  PRODUCT_IMAGE_BUCKET,
} from "@/lib/catalog/image-pipeline";
import {
  normalizeVariants,
  updateProductSchema,
} from "@/lib/catalog/validation";
import type { ProductUnit } from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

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
  use_store_quick_defaults?: boolean | null;
  quick_weights_g?: number[] | null;
  quick_amounts_paise?: number[] | null;
  quick_counts?: number[] | null;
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
      { error: "Invalid product ID.", code: "VALIDATION_ERROR" },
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
      { error: "Only owners or managers can edit products.", code: "FORBIDDEN" },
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

  const parsed = updateProductSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check product details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  if (
    parsed.data.imagePath !== undefined &&
    parsed.data.imagePath !== null &&
    !isStoreScopedImagePath(parsed.data.imagePath, actor.storeId)
  ) {
    return NextResponse.json(
      { error: "Invalid product image path.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: existingData, error: fetchErr } = await supabase
    .from("products")
    .select(
      "id, category_id, name, unit, price_paise, variants, image_path, pricing_basis, is_active, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
    )
    .eq("id", id)
    .eq("store_id", actor.storeId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "Could not load product. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const existing = existingData as ProductRow | null;
  if (!existing) {
    return NextResponse.json(
      { error: "Product not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const priceChanged =
    parsed.data.pricePaise !== undefined &&
    parsed.data.pricePaise !== existing.price_paise;
  const unitChanged =
    parsed.data.unit !== undefined && parsed.data.unit !== existing.unit;

  if ((priceChanged || unitChanged) && !hasPermission(actor, "edit_price")) {
    return NextResponse.json(
      {
        error: "Ask the owner to change prices or selling units.",
        code: "PRICE_PERMISSION_REQUIRED",
      },
      { status: 403 },
    );
  }

  const payload: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) payload.name = parsed.data.name;
  if (parsed.data.categoryId !== undefined) {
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
    payload.category_id = parsed.data.categoryId;
  }
  if (parsed.data.unit !== undefined) payload.unit = parsed.data.unit;
  if (priceChanged) payload.price_paise = parsed.data.pricePaise;
  if (parsed.data.variants !== undefined) {
    payload.variants = normalizeVariants(parsed.data.variants);
  }
  if (parsed.data.imagePath !== undefined) {
    payload.image_path = parsed.data.imagePath;
  }
  if (parsed.data.pricingBasis !== undefined) {
    payload.pricing_basis = parsed.data.pricingBasis;
  }
  if (parsed.data.isActive !== undefined) {
    payload.is_active = parsed.data.isActive;
  }

  const effectiveUseStoreDefaults =
    parsed.data.useStoreQuickDefaults ?? existing.use_store_quick_defaults ?? true;
  const hasNonNullQuickArray =
    (parsed.data.quickWeightsG !== undefined &&
      parsed.data.quickWeightsG !== null) ||
    (parsed.data.quickAmountsPaise !== undefined &&
      parsed.data.quickAmountsPaise !== null) ||
    (parsed.data.quickCounts !== undefined &&
      parsed.data.quickCounts !== null);

  if (effectiveUseStoreDefaults && hasNonNullQuickArray) {
    return NextResponse.json(
      {
        error:
          "Turn off 'Use store defaults' before setting custom quick options.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  if (parsed.data.useStoreQuickDefaults === true) {
    payload.use_store_quick_defaults = true;
    payload.quick_weights_g = null;
    payload.quick_amounts_paise = null;
    payload.quick_counts = null;
  } else {
    if (parsed.data.useStoreQuickDefaults !== undefined) {
      payload.use_store_quick_defaults = parsed.data.useStoreQuickDefaults;
    }
    if (parsed.data.quickWeightsG !== undefined) {
      payload.quick_weights_g = parsed.data.quickWeightsG;
    }
    if (parsed.data.quickAmountsPaise !== undefined) {
      payload.quick_amounts_paise = parsed.data.quickAmountsPaise;
    }
    if (parsed.data.quickCounts !== undefined) {
      payload.quick_counts = parsed.data.quickCounts;
    }
  }

  if (Object.keys(payload).length === 0) {
    return NextResponse.json({
      product: {
        id: existing.id,
        categoryId: existing.category_id,
        name: existing.name,
        unit: existing.unit,
        pricePaise: existing.price_paise,
        variants: Array.isArray(existing.variants) ? existing.variants : [],
        imagePath: existing.image_path,
        pricingBasis: existing.pricing_basis ?? null,
        isActive: existing.is_active,
      },
    });
  }

  const { data: updatedData, error: updateErr } = await supabase
    .from("products")
    .update(payload)
    .eq("id", existing.id)
    .eq("store_id", actor.storeId)
    .select(
      "id, category_id, name, unit, price_paise, variants, image_path, pricing_basis, is_active, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
    )
    .single();

  if (updateErr || !updatedData) {
    return NextResponse.json(
      { error: "Could not save product. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  // Best-effort cleanup of replaced store-scoped image only if unreferenced by other products
  if (
    parsed.data.imagePath !== undefined &&
    existing.image_path &&
    existing.image_path !== parsed.data.imagePath &&
    isStoreScopedImagePath(existing.image_path, actor.storeId)
  ) {
    const { count, error: refErr } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("store_id", actor.storeId)
      .eq("image_path", existing.image_path);

    if (!refErr && count === 0) {
      try {
        const { error: removeErr } = await supabase.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .remove([existing.image_path]);
        if (removeErr) {
          console.error("Failed to remove replaced product image:", removeErr.message);
        }
      } catch (err) {
        console.error("Exception removing replaced product image:", err);
      }
    }
  }

  const row = updatedData as ProductRow;
  return NextResponse.json({
    product: {
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
      unit: row.unit,
      pricePaise: row.price_paise,
      variants: Array.isArray(row.variants) ? row.variants : [],
      imagePath: row.image_path,
      pricingBasis: row.pricing_basis ?? null,
      isActive: row.is_active,
      useStoreQuickDefaults: row.use_store_quick_defaults,
      quickWeightsG: row.quick_weights_g,
      quickAmountsPaise: row.quick_amounts_paise,
      quickCounts: row.quick_counts,
    },
  });
}

