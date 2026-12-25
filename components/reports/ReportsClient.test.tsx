import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportsClient } from "./ReportsClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("ReportsClient", () => {
  it("renders totals, 4-tile payment mode grid including Split, due card, top items, staff sales, and CSV link", () => {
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
          splitPaidPaise: 350000,
          creditPaise: 280000,
          outstandingDuePaise: 1845000,
          dueCustomerCount: 12,
          topItems: [
            {
              productId: "p1",
              productName: "നാടൻ കോഴി (Country Chicken)",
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
          ordersReport: null,
          error: null,
        }}
      />,
    );

    expect(screen.getByTestId("reports-total-sales")).toHaveTextContent(
      "₹28,450",
    );

    const paymentGrid = screen.getByRole("region", {
      name: "Sales by payment mode",
    });
    expect(paymentGrid.className).toContain("grid-cols-2");
    expect(paymentGrid.className).toContain("md:grid-cols-4");
    expect(within(paymentGrid).getByText("Cash")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("₹14,200")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("UPI")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("₹11,450")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("Credit")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("₹2,800")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("Split")).toBeInTheDocument();
    expect(within(paymentGrid).getByText("₹3,500")).toBeInTheDocument();
    expect(screen.queryByText(/Split paid \(Cash\/UPI\)/i)).not.toBeInTheDocument();

    expect(screen.getByText("₹18,450 due")).toBeInTheDocument();

    const topItemsSection = screen.getByRole("region", {
      name: "Top 5 items sold",
    });
    expect(
      within(topItemsSection).getByText("നാടൻ കോഴി (Country Chicken)"),
    ).toBeInTheDocument();
    expect(within(topItemsSection).getByText("₹11,880")).toBeInTheDocument();
    expect(within(topItemsSection).getByText("54 kg")).toBeInTheDocument();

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
          ordersReport: null,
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

