import { afterEach, describe, expect, test, vi } from "vitest";

const { cookieStoreMock, createServerClientSpy } = vi.hoisted(() => ({
  cookieStoreMock: {
    getAll: vi.fn(() => [{ name: "sb-token", value: "abc" }]),
    set: vi.fn(),
  },
  createServerClientSpy: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => cookieStoreMock),
}));

vi.mock("@supabase/ssr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/ssr")>();
  return {
    ...actual,
    createServerClient: (
      url: string,
      key: string,
      options: Parameters<typeof actual.createServerClient>[2],
    ) => {
      createServerClientSpy(url, key, options);
      return actual.createServerClient(url, key, options);
    },
  };
});

import { createServerSupabaseClient } from "./server";

describe("createServerSupabaseClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  test("creates a server client and wires cookie getAll/setAll", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-value");

    const client = await createServerSupabaseClient();
    expect(client).toBeDefined();
    expect(typeof client.from).toBe("function");

    const options = createServerClientSpy.mock.calls[0]?.[2];
    expect(options?.cookies.getAll()).toEqual([
      { name: "sb-token", value: "abc" },
    ]);

    options?.cookies.setAll([
      { name: "sb-refresh", value: "xyz", options: { path: "/" } },
    ]);
    expect(cookieStoreMock.set).toHaveBeenCalledWith("sb-refresh", "xyz", {
      path: "/",
    });
  });

  test("ignores cookie write errors in Server Component renders", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-value");
    cookieStoreMock.set.mockImplementationOnce(() => {
      throw new Error("Cookies can only be modified in a Server Action");
    });

    await createServerSupabaseClient();
    const options = createServerClientSpy.mock.calls[0]?.[2];

    expect(() =>
      options?.cookies.setAll([
        { name: "sb-refresh", value: "xyz", options: { path: "/" } },
      ]),
    ).not.toThrow();
  });
});
