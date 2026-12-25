import { NextResponse } from "next/server";
import { validateJsonPostOrigin } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import { whatsappSettingsSchema } from "@/lib/reports/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
      { error: "Only the shop owner can change bill settings.", code: "FORBIDDEN" },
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

  const parsed = whatsappSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Check template fields.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("stores")
    .update({
      bill_footer: parsed.data.billFooter,
      whatsapp_template: parsed.data.whatsappTemplate,
      whatsapp_reminder_template: parsed.data.whatsappReminderTemplate,
      whatsapp_ready_template: parsed.data.whatsappReadyTemplate,
      whatsapp_ask_before_send: parsed.data.whatsappAskBeforeSend,
    })
    .eq("id", actor.storeId)
    .select(
      "bill_footer, whatsapp_template, whatsapp_reminder_template, whatsapp_ready_template, whatsapp_ask_before_send",
    )
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Could not save WhatsApp settings. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const row = data as {
    bill_footer: string;
    whatsapp_template: string;
    whatsapp_reminder_template: string;
    whatsapp_ready_template: string;
    whatsapp_ask_before_send: boolean;
  };

  return NextResponse.json({
    settings: {
      billFooter: row.bill_footer ?? "",
      whatsappTemplate: row.whatsapp_template ?? "",
      whatsappReminderTemplate: row.whatsapp_reminder_template ?? "",
      whatsappReadyTemplate: row.whatsapp_ready_template ?? "",
      whatsappAskBeforeSend: Boolean(row.whatsapp_ask_before_send),
    },
  });
}

