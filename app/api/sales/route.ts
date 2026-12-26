import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { createSaleSchema } from "@/lib/sales/validation";
import {
  isSupabaseSchemaError,
  SYSTEM_UPDATE_MESSAGE,
} from "@/lib/supabase/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type CreatedSaleRow = {
  sale_id: string;
  bill_no: number;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  paid_paise: number;
  due_paise: number;
  created_at: string;
  customer_balance_paise: number;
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = createSaleSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Check sale details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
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

  if (parsed.data.paymentMode === "credit" && !parsed.data.customerId) {
    return NextResponse.json(
      { error: "Choose a customer for credit.", code: "CUSTOMER_REQUIRED" },
      { status: 400 },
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

  const { data, error } = await supabase.rpc("create_sale", {
    p_customer_id: parsed.data.customerId,
    p_payment_mode: parsed.data.paymentMode,
    p_discount_paise: parsed.data.discountPaise,
    p_paid_paise: parsed.data.paidPaise,
    p_items: rpcItems,
    p_idempotency_key: parsed.data.idempotencyKey ?? null,
  });

  if (error) {
    if (isSupabaseSchemaError(error)) {
      return NextResponse.json(
        { error: SYSTEM_UPDATE_MESSAGE, code: "SYSTEM_UPDATE" },
        { status: 503 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: error.message, code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    if (error.code === "23503") {
      return NextResponse.json(
        {
          error: "Selected customer or product was not found.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 },
      );
    }
    if (error.code === "42501") {
      return NextResponse.json(
        {
          error: "You do not have permission for this sale action.",
          code: "FORBIDDEN",
        },
        { status: 403 },
      );
    }
    return NextResponse.json(
      {
        error: "Could not save sale. Check your internet and try again.",
        code: "SERVER_ERROR",
      },
      { status: 500 },
    );
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | CreatedSaleRow
    | undefined;

  if (!row?.sale_id) {
    return NextResponse.json(
      { error: "Could not save sale. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      sale: {
        id: row.sale_id,
        billNo: row.bill_no,
        subtotalPaise: row.subtotal_paise,
        discountPaise: row.discount_paise,
        totalPaise: row.total_paise,
        paidPaise: row.paid_paise,
        duePaise: row.due_paise,
        createdAt: row.created_at,
        customerBalancePaise: row.customer_balance_paise,
      },
    },
    { status: 201 },
  );
}

