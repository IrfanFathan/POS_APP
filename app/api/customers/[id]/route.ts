import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { updateCustomerSchema } from "@/lib/customers/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidSchema = z.uuid();

type RouteContext = {
  params: Promise<{ id: string }>;
};

type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  notes: string;
};

export async function PATCH(request: Request, context: RouteContext) {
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

  const parsed = updateCustomerSchema.safeParse(rawBody);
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
    .update({
      name: parsed.data.name,
      phone: normalizedPhone,
      notes: parsed.data.notes,
    })
    .eq("store_id", actor.storeId)
    .eq("id", id)
    .eq("is_active", true)
    .select("id, name, phone, notes")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error: "Another customer already uses this phone number.",
          code: "DUPLICATE_PHONE",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not update customer. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Customer not found.", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const row = data as CustomerRow;
  return NextResponse.json({
    customer: {
      id: row.id,
      name: row.name,
      phone: row.phone,
      notes: row.notes ?? "",
    },
  });
}

