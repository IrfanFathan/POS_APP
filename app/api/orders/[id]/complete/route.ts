import { NextResponse } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/auth/permissions";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { formatBillNumber, formatTokenNumber } from "@/lib/format";
import { mapOrderRpcError } from "@/lib/orders/api-errors";
import { completeOrderSchema } from "@/lib/orders/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const idParamSchema = z.uuid();

type CompletedOrderRow = {
  order_id: string;
  token_no: number;
  sale_id: string;
  bill_no: number;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  paid_paise: number;
  due_paise: number;
  created_at: string;
  customer_balance_paise: number;
  version: number;
  already_completed: boolean;
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const { id } = await context.params;
  if (!idParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid order ID.", code: "VALIDATION_ERROR" },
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const parsed = completeOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Check payment details.",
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

  if (parsed.data.paymentMode === "credit" && !parsed.data.customerId) {
    return NextResponse.json(
      { error: "Choose a customer for credit.", code: "CUSTOMER_REQUIRED" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("complete_open_order", {
    p_order_id: id,
    p_expected_version: parsed.data.expectedVersion,
    p_customer_id: parsed.data.customerId,
    p_payment_mode: parsed.data.paymentMode,
    p_discount_paise: parsed.data.discountPaise,
    p_paid_paise: parsed.data.paidPaise,
    p_complete_request_id: parsed.data.completeRequestId ?? null,
  });

  if (error) {
    return mapOrderRpcError(error);
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | CompletedOrderRow
    | undefined;

  if (!row?.sale_id) {
    return NextResponse.json(
      { error: "Could not complete order. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      sale: {
        id: row.sale_id,
        billNo: row.bill_no,
        billNumber: formatBillNumber(row.bill_no),
        orderId: row.order_id,
        tokenNo: row.token_no,
        tokenNumber: formatTokenNumber(row.token_no),
        subtotalPaise: row.subtotal_paise,
        discountPaise: row.discount_paise,
        totalPaise: row.total_paise,
        paidPaise: row.paid_paise,
        duePaise: row.due_paise,
        createdAt: row.created_at,
        customerBalancePaise: row.customer_balance_paise,
        alreadyCompleted: row.already_completed,
      },
    },
    { status: row.already_completed ? 200 : 201 },
  );
}

