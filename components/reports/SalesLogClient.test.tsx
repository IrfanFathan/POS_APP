import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SalesLogClient } from "./SalesLogClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const SALES = [
  {
    id: "sale-1",
    billNo: 1048,
    billNumber: "B-001048",
    createdAt: "2026-12-20T05:00:00Z",
    staffId: "s1",
    staffName: "Arun",
    customerId: "c1",
    customerName: "Rahim Hotel",
    paymentMode: "credit" as const,
    subtotalPaise: 85000,
    discountPaise: 0,
    totalPaise: 85000,
    paidPaise: 0,
    duePaise: 85000,
    voidedAt: null,
    voidReason: null,
  },
  {
    id: "sale-2",
    billNo: 1046,
    billNumber: "B-001046",
    createdAt: "2026-12-20T04:00:00Z",
    staffId: "s1",
    staffName: "Arun",
    customerId: null,
    customerName: "Walk-in",
    paymentMode: "cash" as const,
    subtotalPaise: 62000,
    discountPaise: 0,
    totalPaise: 62000,
    paidPaise: 62000,
    duePaise: 0,
    voidedAt: "2026-12-20T04:10:00Z",
    voidReason: "Wrong weight",
  },
];

describe("SalesLogClient", () => {
  it("renders voided sales with strikethrough and Voided badge, and filters cleanly", async () => {
    const user = userEvent.setup();
    render(
      <SalesLogClient
        initialSales={SALES}
        staffOptions={[{ id: "s1", name: "Arun" }]}
        initialError={null}
        range="today"
        selectedStaffId="all"
      />,
    );

    const voidedAmount = screen.getByText("₹620");
    expect(voidedAmount).toHaveClass("line-through");
    expect(screen.getByText("B-001048")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Voided" }));
    expect(screen.queryByText("Rahim Hotel")).not.toBeInTheDocument();
    expect(screen.getByText("₹620")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All bills" }));
    await user.type(screen.getByLabelText("Search bill number or customer"), "1048");
    expect(screen.getByText("Rahim Hotel")).toBeInTheDocument();
    expect(screen.queryByText("Walk-in")).not.toBeInTheDocument();
  });
});

