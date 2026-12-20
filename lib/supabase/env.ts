import { z } from "zod";

const supabasePublicEnvSchema = z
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
    anonKey: z
      .string({ error: "NEXT_PUBLIC_SUPABASE_ANON_KEY is required." })
      .trim()
      .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required."),
  })
  .readonly();

export type SupabasePublicEnv = z.infer<typeof supabasePublicEnvSchema>;

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const parsed = supabasePublicEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => issue.message)
      .join(" ");
    throw new Error(`Invalid Supabase environment configuration: ${details}`);
  }

  return parsed.data;
}
