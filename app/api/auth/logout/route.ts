import { NextResponse } from "next/server";
import { validateSameOriginRequest } from "@/lib/auth/request-guard";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const originErr = validateSameOriginRequest(request);
  if (originErr) return originErr;

  try {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return NextResponse.json(
        { error: "Could not sign out cleanly. Please retry." },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not sign out cleanly. Please retry." },
      { status: 500 },
    );
  }
}
