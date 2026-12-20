import { afterEach, describe, expect, test, vi } from "vitest";
import { createBrowserSupabaseClient } from "./client";

describe("createBrowserSupabaseClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("creates a browser client when public env vars are set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-value");

    const client = createBrowserSupabaseClient();
    expect(client).toBeDefined();
    expect(typeof client.from).toBe("function");
    expect(typeof client.auth.getUser).toBe("function");
  });
});
