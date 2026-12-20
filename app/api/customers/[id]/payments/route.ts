import { NextResponse } from "next/server";
import { z } from "zod";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { recordPaymentSchema } from "@/lib/customers/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidSchema = z.uuid();

type RouteContext = {
  params: Promise<{ id: string }>;
};

type PaymentRpcRow = {
  entry_id: string;
  amount_paise: number;
  payment_mode: "cash" | "upi";
  note: string;
  created_at: string;
  customer_balance_paise: number | string;
  replayed: boolean;
};

export async function POST(request: Request, context: RouteContext) {
  const originErr = validateJsonPostOrigin(request);
  if (originErr) return originErr;

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid customer ID.", code: "BAD_REQUEST" },
      { status: 400 },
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

  const parsed = recordPaymentSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check payment details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("record_customer_payment", {
    p_customer_id: id,
    p_amount_paise: parsed.data.amountPaise,
    p_payment_mode: parsed.data.paymentMode,
    p_note: parsed.data.note,
    p_idempotency_key: parsed.data.idempotencyKey ?? null,
  });

  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "You do not have permission to record payments.", code: "FORBIDDEN" },
        { status: 403 },
      );
    }
    if (error.code === "23503") {
      return NextResponse.json(
        { error: "Customer not found.", code: "NOT_FOUND" },
        { status: 404 },
      );
    }
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error:
            "This payment request conflicts with an earlier payment. Close and reopen the sheet to try again.",
          code: "IDEMPOTENCY_CONFLICT",
        },
        { status: 409 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "Invalid payment details.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Could not save payment. Check your connection and try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = (Array.isArray(data) ? data[0] : data) as PaymentRpcRow | undefined;
  if (!row) {
    return NextResponse.json(
      { error: "Could not save payment. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      entry: {
        id: row.entry_id,
        amountPaise: row.amount_paise,
        paymentMode: row.payment_mode,
        note: row.note ?? "",
        createdAt: row.created_at,
      },
      customerBalancePaise: Number(row.customer_balance_paise) || 0,
      replayed: Boolean(row.replayed),
    },
    { status: row.replayed ? 200 : 201 },
  );
}

