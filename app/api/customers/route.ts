import { NextResponse } from "next/server";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { createCustomerQuickSchema } from "@/lib/sales/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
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

  const parsed = createCustomerQuickSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Check customer details.";
    return NextResponse.json(
      { error: firstIssue, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const normalizedPhone = parsed.data.phone
    ? normalizeIndianPhone(parsed.data.phone)
    : null;

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({
      store_id: actor.storeId,
      name: parsed.data.name,
      phone: normalizedPhone,
      is_active: true,
    })
    .select("id, name, phone")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      return NextResponse.json(
        {
          error: "A customer with this phone number already exists.",
          code: "DUPLICATE_PHONE",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not add customer. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = data as CustomerRow;
  return NextResponse.json(
    {
      customer: {
        id: row.id,
        name: row.name,
        phone: row.phone,
        balancePaise: 0,
      },
    },
    { status: 201 },
  );
}

