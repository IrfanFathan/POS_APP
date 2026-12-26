import { NextResponse } from "next/server";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import {
  normalizeStorePhone,
  updateStoreSchema,
} from "@/lib/store/validation";
import type { PricingBasis } from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type StoreDbRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
  bill_footer: string;
  timezone: string;
  default_pricing_basis: PricingBasis;
  order_warn_minutes: number;
  order_urgent_minutes: number;
  quick_weights_g: number[];
  quick_amounts_paise: number[];
  quick_counts: number[];
};

export async function PATCH(request: Request) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  if (actor.role !== "owner") {
    return NextResponse.json(
      { error: "Only store owners can edit store details.", code: "FORBIDDEN" },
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

  const parsed = updateStoreSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check store details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const normalizedPhone = normalizeStorePhone(parsed.data.phone);
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("stores")
    .update({
      name: parsed.data.name,
      address: parsed.data.address,
      phone: normalizedPhone,
      bill_footer: parsed.data.billFooter,
      timezone: parsed.data.timezone,
      default_pricing_basis: parsed.data.defaultPricingBasis,
      order_warn_minutes: parsed.data.orderWarnMinutes,
      order_urgent_minutes: parsed.data.orderUrgentMinutes,
      ...(parsed.data.quickWeightsG !== undefined
        ? { quick_weights_g: parsed.data.quickWeightsG }
        : {}),
      ...(parsed.data.quickAmountsPaise !== undefined
        ? { quick_amounts_paise: parsed.data.quickAmountsPaise }
        : {}),
      ...(parsed.data.quickCounts !== undefined
        ? { quick_counts: parsed.data.quickCounts }
        : {}),
    })
    .eq("id", actor.storeId)
    .select(
      "id, name, address, phone, bill_footer, timezone, default_pricing_basis, order_warn_minutes, order_urgent_minutes, quick_weights_g, quick_amounts_paise, quick_counts",
    )
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Could not save store details. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = data as StoreDbRow;
  return NextResponse.json({
    store: {
      id: row.id,
      name: row.name,
      address: row.address,
      phone: row.phone,
      billFooter: row.bill_footer,
      timezone: row.timezone ?? "Asia/Kolkata",
      defaultPricingBasis: row.default_pricing_basis ?? "final_weight",
      orderWarnMinutes: row.order_warn_minutes ?? 10,
      orderUrgentMinutes: row.order_urgent_minutes ?? 20,
      quickWeightsG: row.quick_weights_g,
      quickAmountsPaise: row.quick_amounts_paise,
      quickCounts: row.quick_counts,
    },
  });
}

