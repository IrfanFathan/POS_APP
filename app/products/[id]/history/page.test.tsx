import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

const { mockCheckRouteAccess, mockGetProductPriceHistory } = vi.hoisted(() => ({
  mockCheckRouteAccess: vi.fn(),
  mockGetProductPriceHistory: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  checkRouteAccess: mockCheckRouteAccess,
}));

vi.mock("@/lib/catalog/queries", () => ({
  getProductPriceHistory: mockGetProductPriceHistory,
}));

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({
    title,
    subtitle,
    children,
  }: {
    title: string;
    subtitle?: string;
    children: React.ReactNode;
  }) => (
    <div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      {children}
    </div>
  ),
}));

import PriceHistoryPage from "./page";

describe("PriceHistoryPage", () => {
  const productId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

  test("renders Current badge on the entry flagged isCurrent rather than blindly on index 0", async () => {
    mockCheckRouteAccess.mockResolvedValueOnce({
      authorized: true,
      staff: {
        id: "staff-1",
        storeId: "store-1",
        storeName: "Malabar Poultry",
        name: "Ameen",
        role: "owner",
      },
    });

    mockGetProductPriceHistory.mockResolvedValueOnce({
      product: {
        id: productId,
        name: "Broiler Chicken",
        unit: "kg",
        pricePaise: 22000,
      },
      entries: [
        {
          id: "entry-change",
          oldPricePaise: 21000,
          newPricePaise: 22000,
          changedByName: "Rafi",
          changedByRole: "manager",
          createdAt: "2026-12-21T12:00:00Z",
          isCurrent: true,
        },
        {
          id: "entry-initial",
          oldPricePaise: null,
          newPricePaise: 22000,
          changedByName: "System",
          changedByRole: null,
          createdAt: "2026-12-24T12:00:00Z",
          isCurrent: false,
        },
      ],
      notFound: false,
      error: null,
    });

    const element = await PriceHistoryPage({
      params: Promise.resolve({ id: productId }),
    });
    render(element);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("Current")).toBeInTheDocument();
    expect(within(items[1]!).queryByText("Current")).not.toBeInTheDocument();
    expect(
      within(items[1]!).getByText(/Initial price:\s*₹220\/kg/),
    ).toBeInTheDocument();
  });
});
