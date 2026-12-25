import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { OrderSummaryView } from "@/lib/orders/queries";
import { CancelOrderDialog } from "./CancelOrderDialog";
import { WaitTimeBadge } from "./OrderBadges";
import { OrderCollectPaymentSheet } from "./OrderCollectPaymentSheet";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const sampleOrder: OrderSummaryView = {
  id: "11111111-2222-4333-8444-555555555555",
  tokenNo: 12,
  tokenNumber: "T-12",
  tokenDate: "2026-12-25",
  status: "ready",
  version: 3,
  customerId: null,
  customerName: "Walk-in",
  customerPhone: null,
  createdByName: "Arun",
  preparedByName: "Rafi",
  completedByName: null,
  cancelledByName: null,
  saleId: null,
  billNumber: null,
  subtotalPaise: 26400,
  discountPaise: 0,
  totalPaise: 26400,
  notes: "Curry cut",
  cancelReason: null,
  isWaste: false,
  preparingAt: "2026-12-25T10:02:00Z",
  readyAt: "2026-12-25T10:12:00Z",
  completedAt: null,
  cancelledAt: null,
  createdAt: "2026-12-25T10:00:00Z",
  items: [
    {
      id: "item-1",
      productId: "prod-1",
      productName: "Broiler Chicken",
      unit: "kg",
      unitPricePaise: 22000,
      pricingBasis: "final_weight",
      plannedQuantity: 1000,
      finalQuantity: 1200,
      lineTotalPaise: 26400,
      variants: ["Curry Cut"],
    },
  ],
};

describe("Open Order UI components", () => {
  it("renders WaitTimeBadge with icon + text + accessible label (not color alone)", () => {
    const nowMs = Date.parse("2026-12-25T10:25:00Z");
    render(
      <WaitTimeBadge
        createdAtIso="2026-12-25T10:00:00Z"
        warnMinutes={10}
        urgentMinutes={20}
        nowMs={nowMs}
      />,
    );

    const badge = screen.getByLabelText("Waiting 25 minutes, Urgent");
    expect(badge).toHaveTextContent("25m • Urgent");
    expect(badge.className).toContain("bg-danger-container");
  });

  it("requires a reason and defaults waste switch ON for post-prep cancellation", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <CancelOrderDialog
        isOpen
        tokenNumber="T-12"
        orderStatus="preparing"
        cancelling={false}
        error={null}
        canRetry={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Customer left" }));
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));
    expect(onConfirm).toHaveBeenCalledWith("Customer left", true);
  });

  it("disables Complete Sale when Credit is chosen for Walk-in", async () => {
    const user = userEvent.setup();
    render(
      <OrderCollectPaymentSheet
        isOpen
        order={sampleOrder}
        customers={[]}
        canDiscount={false}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Credit" }));
    expect(
      screen.getByText("Choose a customer for credit or unpaid balance."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Complete Sale" }),
    ).toBeDisabled();
  });
});

