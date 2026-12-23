import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportsClient } from "./ReportsClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("ReportsClient", () => {
  it("renders totals, mode cards, due card, top items chart, staff sales, and CSV link", () => {
    render(
      <ReportsClient
        range="today"
        rangeLabel="Today"
        startDate="2026-12-20"
        endDate="2026-12-20"
        selectedStaffId="all"
        initialReport={{
          totalBills: 10,
          voidedBills: 1,
          totalSalesPaise: 2845000,
          cashPaise: 1420000,
          upiPaise: 1145000,
          splitPaidPaise: 0,
          creditPaise: 280000,
          outstandingDuePaise: 1845000,
          dueCustomerCount: 12,
          topItems: [
            {
              productId: "p1",
              productName: "Broiler Chicken",
              unit: "kg",
              qtySum: 54000,
              revenuePaise: 1188000,
            },
          ],
          salesByStaff: [
            {
              staffId: "s1",
              staffName: "Arun",
              billsCount: 10,
              totalPaise: 2845000,
            },
          ],
          staffOptions: [{ id: "s1", name: "Arun" }],
          error: null,
        }}
      />,
    );

    expect(screen.getByTestId("reports-total-sales")).toHaveTextContent(
      "₹28,450",
    );
    expect(screen.getByText("₹14,200")).toBeInTheDocument();
    expect(screen.getByText("₹11,450")).toBeInTheDocument();
    expect(screen.getByText("₹2,800")).toBeInTheDocument();
    expect(screen.getByText("₹18,450 due")).toBeInTheDocument();
    expect(screen.getByText("Broiler Chicken")).toBeInTheDocument();
    expect(screen.getByText("54 kg • ₹11,880")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export CSV" })).toHaveAttribute(
      "href",
      "/api/reports/export?range=today",
    );

    const dueLink = screen.getByRole("link", { name: /₹18,450 due/i });
    expect(dueLink.className).toContain("bg-danger-container");
  });

  it("renders non-alarming success styling when outstanding due is zero", () => {
    render(
      <ReportsClient
        range="today"
        rangeLabel="Today"
        startDate="2026-12-20"
        endDate="2026-12-20"
        selectedStaffId="all"
        initialReport={{
          totalBills: 0,
          voidedBills: 0,
          totalSalesPaise: 0,
          cashPaise: 0,
          upiPaise: 0,
          splitPaidPaise: 0,
          creditPaise: 0,
          outstandingDuePaise: 0,
          dueCustomerCount: 0,
          topItems: [],
          salesByStaff: [],
          staffOptions: [],
          error: null,
        }}
      />,
    );

    const zeroDueLink = screen.getByRole("link", {
      name: /No pending customer dues/i,
    });
    expect(zeroDueLink.className).toContain("bg-success-container");
    expect(zeroDueLink.className).toContain("text-on-success-container");
    expect(zeroDueLink.className).not.toContain("bg-danger-container");
  });
});

