export const SYSTEM_UPDATE_MESSAGE =
  "System update in progress, please try again in a minute";

export type PostgrestLikeError =
  | {
      code?: string | null;
      status?: number | null;
      message?: string | null;
      details?: string | null;
      hint?: string | null;
    }
  | null
  | undefined;

const SCHEMA_ERROR_CODES = new Set([
  "42703", // Postgres: undefined_column
  "42883", // Postgres: undefined_function
  "42P01", // Postgres: undefined_table
  "PGRST202", // PostgREST: Could not find function in schema cache
  "PGRST204", // PostgREST: Could not find column in schema cache
]);

const SCHEMA_MESSAGE_PATTERNS = [
  /column\s+["'`\w.]+\s+does not exist/i,
  /could not find the\s+['"`]?[\w.]+['"`]?\s+column/i,
  /could not find the function/i,
  /schema cache/i,
  /relation\s+["'`\w.]+\s+does not exist/i,
];

/**
 * Detects PostgreSQL / PostgREST schema-mismatch errors (missing column, missing table,
 * or missing RPC function) so UI surfaces can display a clean maintenance notice without
 * leaking schema names or SQL codes.
 */
export function isSupabaseSchemaError(err: PostgrestLikeError): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }

  const code = typeof err.code === "string" ? err.code.trim().toUpperCase() : "";
  if (SCHEMA_ERROR_CODES.has(code)) {
    return true;
  }

  const combinedText = [err.message, err.details, err.hint]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join(" ");

  if (!combinedText) {
    return false;
  }

  if (err.status === 400 || !code) {
    return SCHEMA_MESSAGE_PATTERNS.some((pattern) => pattern.test(combinedText));
  }

  return false;
}

/**
 * Maps a list of query errors to `SYSTEM_UPDATE_MESSAGE` when any error indicates an
 * un-migrated schema / missing RPC, otherwise returns the sanitized `fallbackMessage`.
 */
export function selectSchemaOrFallbackError(
  errors: readonly PostgrestLikeError[],
  fallbackMessage: string,
): string {
  for (const err of errors) {
    if (isSupabaseSchemaError(err)) {
      return SYSTEM_UPDATE_MESSAGE;
    }
  }
  return fallbackMessage;
}
