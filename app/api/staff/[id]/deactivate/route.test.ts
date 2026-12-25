// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUpdateSingle = vi.fn();
const mockUpdateUserById = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mockMaybeSingle,
          }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              neq: () => ({
                neq: () => ({
                  select: () => ({
                    single: mockUpdateSingle,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    auth: {
      admin: {
        updateUserById: mockUpdateUserById,
      },
    },
  }),
}));

import { POST } from "./route";

const ownerActor: ActiveStaff = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  storeId: "11111111-1111-4111-8111-111111111111",
  storeName: "Malabar Poultry",
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  name: "Rasheed K",
  phone: "9847000001",
  role: "owner",
  canEditPrice: true,
  canVoid: true,
  canDiscount: true,
  canViewReports: true,
  canCreateOrder: true,
  canMarkReady: true,
  canEditOrderWeight: true,
  canCancelOrder: true,
  isActive: true,
};

const targetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const targetUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";

function makeRequest(id: string) {
  return new Request(`http://localhost:3000/api/staff/${id}/deactivate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify({}),
  });
}

describe("POST /api/staff/[id]/deactivate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects invalid UUID params with 400", async () => {
    const res = await POST(makeRequest("not-a-uuid"), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(res.status).toBe(400);
    expect(mockGetActiveStaffContext).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(null);
    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects non-owners with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...ownerActor,
      role: "manager",
    });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(403);
    expect(mockUpdateUserById).not.toHaveBeenCalled();
  });

  it("returns 404 when staff is not in the actor store", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(404);
    expect(mockUpdateUserById).not.toHaveBeenCalled();
  });

  it("rejects owner or self deactivation with 400", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: ownerActor.id,
        store_id: ownerActor.storeId,
        user_id: ownerActor.userId,
        name: ownerActor.name,
        role: "owner",
        is_active: true,
      },
      error: null,
    });

    const res = await POST(makeRequest(ownerActor.id), {
      params: Promise.resolve({ id: ownerActor.id }),
    });
    expect(res.status).toBe(400);
    expect(mockUpdateUserById).not.toHaveBeenCalled();
  });

  it("rejects already inactive staff with 400", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        user_id: targetUserId,
        name: "Arun Kumar",
        role: "cashier",
        is_active: false,
      },
      error: null,
    });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(400);
    expect(mockUpdateUserById).not.toHaveBeenCalled();
  });

  it("aborts cleanly without DB write when session revocation fails", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        user_id: targetUserId,
        name: "Arun Kumar",
        role: "cashier",
        is_active: true,
      },
      error: null,
    });
    mockUpdateUserById.mockResolvedValueOnce({
      data: null,
      error: { message: "Auth failure" },
    });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(500);
    expect(mockUpdateSingle).not.toHaveBeenCalled();
  });

  it("unbans auth user if DB soft-deactivate fails or returns 0 rows", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        user_id: targetUserId,
        name: "Arun Kumar",
        role: "cashier",
        is_active: true,
      },
      error: null,
    });
    mockUpdateUserById
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: {}, error: null });
    mockUpdateSingle.mockResolvedValueOnce({ data: null, error: null });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(500);
    expect(mockUpdateUserById).toHaveBeenNthCalledWith(1, targetUserId, {
      ban_duration: "876000h",
    });
    expect(mockUpdateUserById).toHaveBeenNthCalledWith(2, targetUserId, {
      ban_duration: "none",
    });
  });

  it("bans auth user and marks staff inactive without leaking user_id", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(ownerActor);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: targetId,
        store_id: ownerActor.storeId,
        user_id: targetUserId,
        name: "Arun Kumar",
        role: "cashier",
        is_active: true,
      },
      error: null,
    });
    mockUpdateUserById.mockResolvedValueOnce({ data: {}, error: null });
    mockUpdateSingle.mockResolvedValueOnce({ data: { id: targetId }, error: null });

    const res = await POST(makeRequest(targetId), {
      params: Promise.resolve({ id: targetId }),
    });
    expect(res.status).toBe(200);
    expect(mockUpdateUserById).toHaveBeenCalledWith(targetUserId, {
      ban_duration: "876000h",
    });
    const rawJson = await res.text();
    expect(rawJson).not.toContain("user_id");
    expect(rawJson).not.toContain("userId");
    expect(rawJson).not.toContain(targetUserId);
    expect(JSON.parse(rawJson)).toEqual({
      staff: {
        id: targetId,
        isActive: false,
      },
    });
  });
});
