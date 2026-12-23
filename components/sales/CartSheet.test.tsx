import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellCustomer } from "@/lib/sales/queries";
import { CartSheet } from "./CartSheet";
import type { CartItemDraft } from "./WeightEntrySheet";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const sampleItem: CartItemDraft = {
  id: "item-1",
  productId: "prod-1",
  productName: "Broiler Chicken",
  unit: "kg",
  unitPricePaise: 22000,
  imageUrl: null,
  availableVariants: [],
  quantity: 1250,
  variants: ["Curry cut"],
};

const sampleCustomer: SellCustomer = {
  id: "cust-1",
  name: "Rahim Hotel",
  phone: "9847011223",
  balancePaise: 125000,
};

describe("CartSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("blocks Credit sale for Walk-in with inline error and disabled Complete sale button", async () => {
    const user = userEvent.setup();
    render(
      <CartSheet
        isOpen
        items={[sampleItem]}
        selectedCustomer={null}
        canDiscount
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Credit" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a customer for credit",
    );
    expect(
      screen.getByRole("button", { name: /Complete sale/i }),
    ).toBeDisabled();
  });

  it("shows live due on Split payment, submits sale, and navigates to thank-you", async () => {
    const user = userEvent.setup();
    const onSaleCompleted = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ sale: { id: "sale-99" } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <CartSheet
        isOpen
        items={[sampleItem]}
        selectedCustomer={sampleCustomer}
        canDiscount={false}
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={onSaleCompleted}
      />,
    );

    // Discount hidden when !canDiscount
    expect(screen.queryByLabelText("Discount")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Split" }));
    await user.type(screen.getByLabelText("Paid now (₹)"), "100");
    expect(screen.getByRole("status")).toHaveTextContent("₹175");

    await user.click(screen.getByRole("button", { name: /Complete sale/i }));

    await waitFor(() => {
      expect(onSaleCompleted).toHaveBeenCalledWith("sale-99");
    });
    expect(mockPush).toHaveBeenCalledWith("/sell/thank-you/sale-99");
  });

  it("moves focus to Back to products when the last cart item is removed", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <CartSheet
        isOpen
        items={[sampleItem]}
        selectedCustomer={null}
        canDiscount={false}
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={vi.fn()}
      />,
    );

    const removeBtn = screen.getByRole("button", {
      name: /Remove Broiler Chicken/i,
    });
    removeBtn.focus();
    expect(removeBtn).toHaveFocus();
    await user.click(removeBtn);

    rerender(
      <CartSheet
        isOpen
        items={[]}
        selectedCustomer={null}
        canDiscount={false}
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Back to products" }),
    ).toHaveFocus();
  });

  it("links invalid discount input via aria-describedby and labels Walk-in customer button", async () => {
    const user = userEvent.setup();
    render(
      <CartSheet
        isOpen
        items={[sampleItem]}
        selectedCustomer={null}
        canDiscount
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Customer:\s*Walk-in/i }),
    ).toBeInTheDocument();

    const discountInput = screen.getByLabelText("Discount");
    await user.type(discountInput, "1.234");
    // Input keeps decimal digits and if invalid triggers describedby alert
    await user.clear(discountInput);
    await user.type(discountInput, ".");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/Enter a valid discount/i);
    expect(discountInput).toHaveAttribute("aria-describedby", alert.id);
  });
});

