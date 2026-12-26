import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { formatTokenNumber } from "@/lib/format";
import { getOrdersQueueData } from "@/lib/orders/queries";
import { createOrderSchema } from "@/lib/orders/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type CreatedOrderRow = {
  order_id: string;
  token_no: number;
  token_date: string;
  status: string;
  version: number;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  created_at: string;
};

export async function GET() {
  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  const data = await getOrdersQueueData(actor.storeId);
  if (data.error) {
    return NextResponse.json(
      { error: data.error, code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    orders: data.orders,
    settings: data.settings,
  });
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

  if (!hasPermission(actor, "create_order")) {
    return NextResponse.json(
      { error: "Permission to create orders is required.", code: "FORBIDDEN" },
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

  const parsed = createOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Check order details.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  if (parsed.data.discountPaise > 0 && !hasPermission(actor, "discount")) {
    return NextResponse.json(
      {
        error: "Ask the owner for discount permission.",
        code: "DISCOUNT_PERMISSION_REQUIRED",
      },
      { status: 403 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const rpcItems = parsed.data.items.map((item) => ({
    product_id: item.productId,
    entry_mode: item.entryMode ?? "weight",
    ...(item.entryMode === "amount" && item.amountPaise !== undefined
      ? { amount_paise: item.amountPaise }
      : {}),
    quantity: item.quantity,
    options: item.options ?? {},
  }));

  const { data, error } = await supabase.rpc("create_order", {
    p_customer_id: parsed.data.customerId,
    p_notes: parsed.data.notes,
    p_discount_paise: parsed.data.discountPaise,
    p_items: rpcItems,
    p_idempotency_key: parsed.data.idempotencyKey ?? null,
  });

  if (error) {
    if (error.code === "22023" || error.code === "23503") {
      return NextResponse.json(
        { error: error.message, code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "You do not have permission for this action.", code: "FORBIDDEN" },
        { status: 403 },
      );
    }
    return NextResponse.json(
      { error: "Could not create order. Check your internet and try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | CreatedOrderRow
    | undefined;

  if (!row?.order_id) {
    return NextResponse.json(
      { error: "Could not create order. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      order: {
        id: row.order_id,
        tokenNo: row.token_no,
        tokenNumber: formatTokenNumber(row.token_no),
        tokenDate: row.token_date,
        status: row.status,
        version: row.version,
        subtotalPaise: row.subtotal_paise,
        discountPaise: row.discount_paise,
        totalPaise: row.total_paise,
        createdAt: row.created_at,
      },
    },
    { status: 201 },
  );
}

