// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveStaff } from "@/lib/auth/permissions";

const mockGetActiveStaffContext = vi.fn();
const mockUpload = vi.fn();
const mockCreateSignedUrl = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    storage: {
      from: () => ({
        upload: mockUpload,
        createSignedUrl: mockCreateSignedUrl,
      }),
    },
  }),
}));

import { POST } from "./route";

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

const VALID_WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46,
  0x10, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
  0x56, 0x50, 0x38, 0x20,
]);

function makeUploadRequest(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return new Request("http://localhost:3000/api/products/image", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: formData,
  });
}

describe("POST /api/products/image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects cashiers with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce({
      ...managerActor,
      role: "cashier",
    });

    const file = new File([VALID_WEBP], "item.webp", { type: "image/webp" });
    const res = await POST(makeUploadRequest(file));
    expect(res.status).toBe(403);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("rejects non-webp magic bytes even when MIME says image/webp", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(managerActor);

    const fakeFile = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], "fake.webp", {
      type: "image/webp",
    });
    const res = await POST(makeUploadRequest(fakeFile));
    expect(res.status).toBe(400);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("rejects files over 100 KB", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(managerActor);

    const bigBytes = new Uint8Array(100 * 1024 + 1);
    bigBytes.set(VALID_WEBP);
    const bigFile = new File([bigBytes], "big.webp", { type: "image/webp" });
    const res = await POST(makeUploadRequest(bigFile));
    expect(res.status).toBe(400);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("uploads valid WebP under store-scoped path and returns signedUrl", async () => {
    mockGetActiveStaffContext.mockResolvedValueOnce(managerActor);
    mockUpload.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrl.mockResolvedValueOnce({
      data: { signedUrl: "https://local.test/signed/item.webp" },
      error: null,
    });

    const file = new File([VALID_WEBP], "item.webp", { type: "image/webp" });
    const res = await POST(makeUploadRequest(file));
    expect(res.status).toBe(201);

    const [path] = mockUpload.mock.calls[0] as [string];
    expect(path.startsWith(`${managerActor.storeId}/`)).toBe(true);
    expect(path.endsWith(".webp")).toBe(true);

    const json = (await res.json()) as {
      imagePath: string;
      signedUrl: string;
    };
    expect(json.imagePath).toBe(path);
    expect(json.signedUrl).toBe("https://local.test/signed/item.webp");
  });
});

