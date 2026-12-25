// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockCountResult = vi.fn();
const mockDeleteMaybeSingle = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: (table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            eq: () => ({
              eq: mockCountResult,
            }),
          }),
        };
      }
      return {
        delete: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: mockDeleteMaybeSingle,
              }),
            }),
          }),
        }),
      };
    },
  }),
}));

import { DELETE } from "./route";

const managerActor: ActiveStaff = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  storeId: "11111111-1111-4111-8111-111111111111",
  storeName: "Malabar Poultry",
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  name: "Meera Nair",
  phone: "9847000002",
  role: "manager",
  canEditPrice: true,
  canVoid: false,
  canDiscount: true,
  canViewReports: true,
  canCreateOrder: true,
  canMarkReady: true,
  canEditOrderWeight: true,
  canCancelOrder: true,
  isActive: true,
};

const categoryId = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";

function makeDeleteRequest() {
  return new Request(`http://localhost:3000/api/categories/${categoryId}`, {
    method: "DELETE",
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
  });
}

describe("DELETE /api/categories/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks cashiers with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...managerActor,
      role: "cashier",
    });

    const res = await DELETE(makeDeleteRequest(), {
      params: Promise.resolve({ id: categoryId }),
    });
    expect(res.status).toBe(403);
  });

  it("blocks deleting a category that still has products with 409", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(managerActor);
    mockCountResult.mockResolvedValueOnce({ count: 2, error: null });

    const res = await DELETE(makeDeleteRequest(), {
      params: Promise.resolve({ id: categoryId }),
    });
    expect(res.status).toBe(409);
    expect(mockDeleteMaybeSingle).not.toHaveBeenCalled();
  });

  it("deletes an empty category cleanly", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(managerActor);
    mockCountResult.mockResolvedValueOnce({ count: 0, error: null });
    mockDeleteMaybeSingle.mockResolvedValueOnce({
      data: { id: categoryId },
      error: null,
    });

    const res = await DELETE(makeDeleteRequest(), {
      params: Promise.resolve({ id: categoryId }),
    });
    expect(res.status).toBe(200);
  });
});

