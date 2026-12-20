import { describe, expect, test, vi } from "vitest";

const { mockRedirect, mockGetActiveStaffContext } = vi.hoisted(() => ({
  mockRedirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  mockGetActiveStaffContext: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: mockGetActiveStaffContext,
}));

import HomePage from "./page";

describe("HomePage", () => {
  test("redirects unauthenticated users to /login", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(null);
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  test("redirects authenticated active staff to /sell", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({ id: "staff-1" });
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/sell");
  });
});
