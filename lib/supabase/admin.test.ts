// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { createAdminSupabaseClient } from "./admin";

describe("createAdminSupabaseClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("throws when SUPABASE_SERVICE_ROLE_KEY is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    expect(() => createAdminSupabaseClient()).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  test("creates admin client when valid env vars exist", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key-placeholder");

    const admin = createAdminSupabaseClient();
    expect(admin).toBeDefined();
    expect(typeof admin.auth.admin.generateLink).toBe("function");
  });

  test("falls back to SUPABASE_SECRET_KEY when remote URL has a supabase-demo service_role JWT", () => {
    const demoPayload = Buffer.from(
      JSON.stringify({ iss: "supabase-demo", role: "service_role" }),
    ).toString("base64url");
    const demoJwt = `eyJhbGciOiJIUzI1NiJ9.${demoPayload}.testonly`;

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", demoJwt);
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_real");

    const admin = createAdminSupabaseClient();
    expect(admin).toBeDefined();

    vi.stubEnv("SUPABASE_SECRET_KEY", undefined);
    expect(() => createAdminSupabaseClient()).toThrow(/supabase-demo/);
  });
});

