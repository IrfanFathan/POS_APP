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

describe("SellClient per-product last weight chip", () => {
  it("tracks each product's last added weight and offers tap-to-fill without auto-filling or auto-adding", async () => {
    const user = userEvent.setup();
    window.sessionStorage.clear();

    render(
      <SellClient
        initialCategories={[{ id: "cat-1", name: "Chicken", sortOrder: 0 }]}
        initialProducts={[
          {
            id: "prod-broiler",
            categoryId: "cat-1",
            name: "Broiler Chicken",
            unit: "kg",
            pricePaise: 22000,
            variants: [],
            imageUrl: null,
          },
          {
            id: "prod-legs",
            categoryId: "cat-1",
            name: "Chicken Legs",
            unit: "kg",
            pricePaise: 26000,
            variants: [],
            imageUrl: null,
          },
        ]}
        initialCustomers={[]}
        initialError={null}
        canDiscount
      />,
    );

    // First time opening Broiler Chicken: no Last chip yet
    await user.click(screen.getByRole("button", { name: /Broiler Chicken/i }));
    expect(
      screen.queryByRole("button", { name: /^Last:/i }),
    ).not.toBeInTheDocument();

    // Enter 1.5 kg and Add to cart
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Decimal point" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    // Re-opening Broiler Chicken shows "Last: 1.5 kg", starts at 0 (no auto-fill), fills only on tap
    await user.click(screen.getByRole("button", { name: /Broiler Chicken/i }));
    expect(screen.getByTestId("quantity-display")).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeDisabled();

    const lastChip = screen.getByRole("button", { name: "Last: 1.5 kg" });
    await user.click(lastChip);
    expect(screen.getByTestId("quantity-display")).toHaveTextContent("1.5");
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Close sheet" }));

    // Different product should NOT show Broiler's last weight
    await user.click(screen.getByRole("button", { name: /Chicken Legs/i }));
    expect(
      screen.queryByRole("button", { name: /^Last:/i }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close sheet" }));

    // Ignores corrupted float / out-of-range values in sessionStorage without crashing
    window.sessionStorage.setItem(
      "pos_last_qty_v1",
      JSON.stringify({ "prod-legs": 1.5, "prod-broiler": 999_999 }),
    );
    await user.click(screen.getByRole("button", { name: /Chicken Legs/i }));
    expect(
      screen.queryByRole("button", { name: /^Last:/i }),
    ).not.toBeInTheDocument();
  });
});

