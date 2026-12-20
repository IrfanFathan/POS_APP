import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { resolveSupabaseKeyForUrl } from "./env";

if (typeof window !== "undefined") {
  throw new Error("lib/supabase/admin is server-only.");
}

const supabaseUrlSchema = z
  .string({ error: "NEXT_PUBLIC_SUPABASE_URL is required." })
  .trim()
  .pipe(
    z.url({
      protocol: /^https?$/,
      error: "NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP(S) URL.",
    }),
  );

export function createAdminSupabaseClient() {
  const urlResult = supabaseUrlSchema.safeParse(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL,
  );
  if (!urlResult.success) {
    const details = urlResult.error.issues.map((i) => i.message).join(" ");
    throw new Error(`Invalid Supabase admin configuration: ${details}`);
  }

  let serviceRoleKey: string;
  try {
    serviceRoleKey = resolveSupabaseKeyForUrl(
      urlResult.data,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      [process.env.SUPABASE_SECRET_KEY],
      "SUPABASE_SERVICE_ROLE_KEY",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "SUPABASE_SERVICE_ROLE_KEY is required.";
    throw new Error(`Invalid Supabase admin configuration: ${message}`);
  }

  return createClient(urlResult.data, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
