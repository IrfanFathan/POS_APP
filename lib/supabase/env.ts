import { z } from "zod";

const supabaseUrlSchema = z
  .string({ error: "NEXT_PUBLIC_SUPABASE_URL is required." })
  .trim()
  .pipe(
    z.url({
      protocol: /^https?$/,
      error: "NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP(S) URL.",
    }),
  );

const supabasePublicEnvSchema = z
  .object({
    url: supabaseUrlSchema,
    anonKey: z
      .string({ error: "NEXT_PUBLIC_SUPABASE_ANON_KEY is required." })
      .trim()
      .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required."),
  })
  .readonly();

export type SupabasePublicEnv = z.infer<typeof supabasePublicEnvSchema>;

export function isLocalSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "=",
  );
  if (typeof atob === "function") {
    return atob(padded);
  }
  return Buffer.from(padded, "base64").toString("utf8");
}

export function isSupabaseDemoJwt(key: string): boolean {
  const parts = key.trim().split(".");
  if (parts.length !== 3 || !parts[1]) {
    return false;
  }
  try {
    const payload = JSON.parse(decodeBase64Url(parts[1])) as {
      iss?: unknown;
    };
    return payload?.iss === "supabase-demo";
  } catch {
    return false;
  }
}

export function resolveSupabaseKeyForUrl(
  url: string,
  primaryKey: string | undefined,
  fallbackKeys: ReadonlyArray<string | undefined>,
  primaryName: string,
): string {
  const isLocal = isLocalSupabaseUrl(url);
  const candidates = [primaryKey, ...fallbackKeys]
    .map((value) => value?.trim() ?? "")
    .filter((value) => value.length > 0);

  if (candidates.length === 0) {
    throw new Error(`${primaryName} is required.`);
  }

  for (const candidate of candidates) {
    if (isLocal || !isSupabaseDemoJwt(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `${primaryName} uses a local supabase-demo key, which cannot be used with remote Supabase URL.`,
  );
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const urlResult = supabaseUrlSchema.safeParse(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  if (!urlResult.success) {
    const details = urlResult.error.issues
      .map((issue) => issue.message)
      .join(" ");
    throw new Error(`Invalid Supabase environment configuration: ${details}`);
  }

  let resolvedAnonKey: string;
  try {
    resolvedAnonKey = resolveSupabaseKeyForUrl(
      urlResult.data,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      [
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        typeof window === "undefined"
          ? process.env.SUPABASE_ANON_KEY
          : undefined,
      ],
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "NEXT_PUBLIC_SUPABASE_ANON_KEY is required.";
    throw new Error(`Invalid Supabase environment configuration: ${message}`);
  }

  const parsed = supabasePublicEnvSchema.safeParse({
    url: urlResult.data,
    anonKey: resolvedAnonKey,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => issue.message)
      .join(" ");
    throw new Error(`Invalid Supabase environment configuration: ${details}`);
  }

  return parsed.data;
}
