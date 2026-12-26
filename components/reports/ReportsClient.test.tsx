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

  it("renders sales overview KPIs, payment share percentages, orders wait time, and sales over time trend chart", () => {
    render(
      <ReportsClient
        range="7d"
        rangeLabel="Last 7 days"
        startDate="2026-12-14"
        endDate="2026-12-20"
        selectedStaffId="all"
        salesTrend={[
          { key: "2026-12-19", label: "19 Dec", billsCount: 4, totalPaise: 120000 },
          { key: "2026-12-20", label: "20 Dec", billsCount: 6, totalPaise: 240000 },
        ]}
        initialReport={{
          totalBills: 10,
          voidedBills: 2,
          totalSalesPaise: 360000,
          cashPaise: 180000,
          upiPaise: 180000,
          splitPaidPaise: 0,
          creditPaise: 0,
          outstandingDuePaise: 0,
          dueCustomerCount: 0,
          topItems: [
            {
              productId: "p1",
              productName: "Broiler Chicken",
              unit: "kg",
              qtySum: 15000,
              revenuePaise: 360000,
            },
          ],
          salesByStaff: [
            {
              staffId: "s1",
              staffName: "Ameen",
              billsCount: 10,
              totalPaise: 360000,
            },
          ],
          staffOptions: [{ id: "s1", name: "Ameen" }],
          ordersReport: {
            totalOrders: 5,
            completedOrders: 4,
            cancelledOrders: 1,
            cancelledAfterPrepOrders: 0,
            wasteOrdersCount: 1,
            wasteEstimatedPaise: 22000,
            openOrdersNow: 0,
            avgPrepMinutes: 8,
            avgTotalMinutes: 14,
            urgentExceededCount: 1,
          },
          error: null,
        }}
      />,
    );

    const kpiSummary = screen.getByRole("region", { name: "Total sales summary" });
    expect(within(kpiSummary).getByText("₹3,600")).toBeInTheDocument();
    expect(within(kpiSummary).getByText("₹360")).toBeInTheDocument();
    expect(within(kpiSummary).getByText("10")).toBeInTheDocument();
    expect(within(kpiSummary).getByText("2")).toBeInTheDocument();

    const paymentGrid = screen.getByRole("region", { name: "Sales by payment mode" });
    expect(within(paymentGrid).getAllByText("50%")).toHaveLength(2);

    const trendSection = screen.getByRole("region", { name: "Sales over time" });
    expect(within(trendSection).getByText("19 Dec")).toBeInTheDocument();
    expect(within(trendSection).getByText("20 Dec")).toBeInTheDocument();

    const ordersSection = screen.getByRole("region", { name: "Orders and waiting time" });
    expect(within(ordersSection).getByText("8m")).toBeInTheDocument();
    expect(within(ordersSection).getByText(/14m to payment/i)).toBeInTheDocument();
    expect(within(ordersSection).getByText(/1 urgent waits/i)).toBeInTheDocument();
  });

  it("labels Top 5 items quantity as derived (~) when amount-mode sales are included", () => {
    render(
      <ReportsClient
        range="today"
        rangeLabel="Today"
        startDate="2026-12-20"
        endDate="2026-12-20"
        selectedStaffId="all"
        initialReport={{
          totalBills: 2,
          voidedBills: 0,
          totalSalesPaise: 42000,
          cashPaise: 42000,
          upiPaise: 0,
          splitPaidPaise: 0,
          creditPaise: 0,
          outstandingDuePaise: 0,
          dueCustomerCount: 0,
          topItems: [
            {
              productId: "p1",
              productName: "Broiler Chicken",
              unit: "kg",
              qtySum: 1909,
              revenuePaise: 42000,
              hasDerivedQuantity: true,
            },
          ],
          salesByStaff: [],
          staffOptions: [],
          ordersReport: null,
          error: null,
        }}
      />,
    );

    const topItemsSection = screen.getByRole("region", {
      name: "Top 5 items sold",
    });
    expect(within(topItemsSection).getByText("~1.909 kg")).toBeInTheDocument();
    expect(
      within(topItemsSection).getByText(/includes estimated weight from amount sales/i),
    ).toBeInTheDocument();
  });
});

