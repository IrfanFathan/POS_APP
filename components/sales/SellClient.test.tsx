import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SellClient } from "./SellClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

describe("SellClient repeat last order", () => {
  it("prefills customer and cart at current prices and shows price-changed note", async () => {
    const user = userEvent.setup();

    render(
      <SellClient
        initialCategories={[{ id: "cat-1", name: "Chicken", sortOrder: 0 }]}
        initialProducts={[
          {
            id: "prod-1",
            categoryId: "cat-1",
            name: "Broiler Chicken",
            unit: "kg",
            pricePaise: 24000,
            variants: ["Skinless"],
            imageUrl: null,
          },
        ]}
        initialCustomers={[
          {
            id: "cust-1",
            name: "Rahim Hotel",
            phone: "9847012345",
            balancePaise: 120000,
          },
        ]}
        initialError={null}
        canDiscount
        initialRepeatOrder={{
          saleId: "sale-1",
          customerId: "cust-1",
          customerFound: true,
          items: [
            {
              productId: "prod-1",
              productName: "Broiler Chicken",
              unit: "kg",
              quantity: 2000,
              oldPricePaise: 22000,
              currentPricePaise: 24000,
              variants: ["Skinless"],
              availableVariants: ["Skinless"],
              imageUrl: null,
              priceChanged: true,
            },
          ],
          skippedItems: [{ productName: "Old Combo", reason: "inactive" }],
        }}
      />,
    );

    expect(screen.getByText("Rahim Hotel")).toBeInTheDocument();
    expect(screen.getByTestId("cartbar-total")).toHaveTextContent("₹480");
    expect(
      screen.getByText(/Price changed: Broiler Chicken ₹220\/kg → ₹240\/kg/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Skipped Old Combo \(no longer active\)/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Dismiss price change notice" }),
    );
    expect(
      screen.queryByText(/Last order loaded at current prices/i),
    ).not.toBeInTheDocument();
  });
});

