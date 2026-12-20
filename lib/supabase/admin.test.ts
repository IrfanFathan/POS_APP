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
});

