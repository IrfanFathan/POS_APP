import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("lib/supabase/admin is server-only.");
}

const adminEnvSchema = z
  .object({
    url: z
      .string({ error: "NEXT_PUBLIC_SUPABASE_URL is required." })
      .trim()
      .pipe(
        z.url({
          protocol: /^https?$/,
          error: "NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP(S) URL.",
        }),
      ),
    serviceRoleKey: z
      .string({ error: "SUPABASE_SERVICE_ROLE_KEY is required." })
      .trim()
      .min(1, "SUPABASE_SERVICE_ROLE_KEY is required."),
  })
  .readonly();

export function createAdminSupabaseClient() {
  const parsed = adminEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => i.message).join(" ");
    throw new Error(`Invalid Supabase admin configuration: ${details}`);
  }

  return createClient(parsed.data.url, parsed.data.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
