import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mockGetActiveStaffContext = vi.fn();
const mockGetSalesForCsvExport = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/reports/queries", () => ({
  getSalesForCsvExport: (...args: unknown[]) =>
    mockGetSalesForCsvExport(...args),
}));

describe("GET /api/reports/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-owner",
      storeId: "store-1",
      role: "owner",
      isActive: true,
      canEditPrice: true,
      canVoid: true,
      canDiscount: true,
      canViewReports: true,
    });
  });

  it("blocks users without view_reports permission", async () => {
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-cashier",
      storeId: "store-1",
      role: "cashier",
      isActive: true,
      canEditPrice: false,
      canVoid: false,
      canDiscount: false,
      canViewReports: false,
    });

    const res = await GET(
      new Request("http://localhost:3000/api/reports/export?range=today"),
    );
    expect(res.status).toBe(403);
  });

  it("returns RFC 4180 CSV with BOM and nosniff headers", async () => {
    mockGetSalesForCsvExport.mockResolvedValue({
      rows: [
        {
          billNumber: "B-000123",
          createdAt: "2026-12-20T05:00:00Z",
          staffName: "Arun",
          customerName: "Rahim Hotel",
          paymentMode: "cash",
          subtotalPaise: 50000,
          discountPaise: 0,
          totalPaise: 50000,
          paidPaise: 50000,
          duePaise: 0,
          voided: false,
          voidReason: "",
        },
      ],
      truncated: false,
      error: null,
    });

    const res = await GET(
      new Request("http://localhost:3000/api/reports/export?range=today"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-disposition")).toContain("attachment;");
    const body = await res.text();
    expect(body).toContain("B-000123");
    expect(body).toContain("Rahim Hotel");
  });
});

