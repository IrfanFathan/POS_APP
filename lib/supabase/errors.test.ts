import { describe, expect, it } from "vitest";
import {
  isSupabaseSchemaError,
  selectSchemaOrFallbackError,
  SYSTEM_UPDATE_MESSAGE,
} from "./errors";

describe("isSupabaseSchemaError", () => {
  it("detects PostgreSQL undefined column / function / relation codes", () => {
    expect(
      isSupabaseSchemaError({
        code: "42703",
        message: "column products.use_store_quick_defaults does not exist",
      }),
    ).toBe(true);
    expect(
      isSupabaseSchemaError({
        code: "42883",
        message: "function public.derive_grams_from_amount_paise does not exist",
      }),
    ).toBe(true);
    expect(
      isSupabaseSchemaError({
        code: "42P01",
        message: 'relation "public.orders" does not exist',
      }),
    ).toBe(true);
  });

  it("detects PostgREST schema cache error codes (PGRST202 / PGRST204)", () => {
    expect(
      isSupabaseSchemaError({
        code: "PGRST202",
        message: "Could not find the function public.create_sale in the schema cache",
      }),
    ).toBe(true);
    expect(
      isSupabaseSchemaError({
        code: "PGRST204",
        message: "Could not find the 'entry_mode' column of 'sale_items' in the schema cache",
      }),
    ).toBe(true);
  });

  it("detects HTTP 400 PostgREST missing-column / missing-function messages without SQLSTATE", () => {
    expect(
      isSupabaseSchemaError({
        status: 400,
        message: "column stores.quick_weights_g does not exist",
      }),
    ).toBe(true);
    expect(
      isSupabaseSchemaError({
        status: 400,
        details: "Could not find the function public.create_sale(a,b) in schema cache",
      }),
    ).toBe(true);
  });

  it("does not misclassify network, permission, or validation errors", () => {
    expect(isSupabaseSchemaError(null)).toBe(false);
    expect(
      isSupabaseSchemaError({
        code: "42501",
        message: "new row violates row-level security policy",
      }),
    ).toBe(false);
    expect(
      isSupabaseSchemaError({
        code: "23514",
        message: "violates check constraint",
      }),
    ).toBe(false);
    expect(
      isSupabaseSchemaError({
        status: 400,
        message: "invalid input syntax for type uuid",
      }),
    ).toBe(false);
    expect(
      isSupabaseSchemaError({
        message: "FetchError: network timeout",
      }),
    ).toBe(false);
  });

  it("selectSchemaOrFallbackError returns sanitized update message without schema details", () => {
    const msg = selectSchemaOrFallbackError(
      [
        null,
        {
          code: "42703",
          message: "column products.use_store_quick_defaults does not exist",
        },
      ],
      "Could not load products. Try again.",
    );

    expect(msg).toBe(SYSTEM_UPDATE_MESSAGE);
    expect(msg).toBe("System update in progress, please try again in a minute");
    expect(msg).not.toMatch(/42703|PGRST|use_store_quick_defaults|column/i);
  });
});
