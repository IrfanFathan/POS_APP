import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProductsListClient } from "@/components/catalog/ProductsListClient";
import { CartSheet } from "./CartSheet";
import { SellClient } from "./SellClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const MALAYALAM_PRODUCT = {
  id: "prod-ml-1",
  categoryId: "cat-ml-1",
  name: "നാടൻ കോഴി (Country Chicken)",
  unit: "kg" as const,
  pricePaise: 38000,
  variants: ["കറി കട്ട്", "തൊലി കളഞ്ഞത്"],
  imageUrl: null,
};

describe("Malayalam product names across Sale, Products, and Cart", () => {
  it("renders Malayalam name with malayalam-text class on Sale screen and WeightEntrySheet", async () => {
    const user = userEvent.setup();
    render(
      <SellClient
        initialCategories={[
          { id: "cat-ml-1", name: "നാടൻ കോഴി", sortOrder: 0 },
        ]}
        initialProducts={[MALAYALAM_PRODUCT]}
        initialCustomers={[]}
        initialError={null}
        canDiscount
      />,
    );

    const tileName = screen.getByText(MALAYALAM_PRODUCT.name);
    expect(tileName).toHaveClass("malayalam-text");

    await user.click(
      screen.getByRole("button", { name: /നാടൻ കോഴി \(Country Chicken\)/i }),
    );
    expect(screen.getByRole("dialog")).toHaveAccessibleName(
      MALAYALAM_PRODUCT.name,
    );
    expect(screen.getByRole("button", { name: "കറി കട്ട്" })).toBeInTheDocument();
  });

  it("renders Malayalam name with malayalam-text class on Products list", () => {
    render(
      <ProductsListClient
        initialCategories={[
          {
            id: "cat-ml-1",
            name: "നാടൻ കോഴി",
            sortOrder: 0,
            isActive: true,
            productCount: 1,
          },
        ]}
        initialProducts={[
          {
            ...MALAYALAM_PRODUCT,
            categoryName: "നാടൻ കോഴി",
            imagePath: null,
            pricingBasis: null,
            isActive: true,
          },
        ]}
        initialError={null}
        canEditPrice
      />,
    );

    const prodText = screen.getByText(MALAYALAM_PRODUCT.name);
    expect(prodText).toHaveClass("malayalam-text");
  });

  it("renders Malayalam name and variants cleanly inside CartSheet", () => {
    render(
      <CartSheet
        isOpen
        items={[
          {
            id: "line-1",
            productId: MALAYALAM_PRODUCT.id,
            productName: MALAYALAM_PRODUCT.name,
            unit: "kg",
            unitPricePaise: 38000,
            imageUrl: null,
            availableVariants: MALAYALAM_PRODUCT.variants,
            quantity: 1500,
            variants: ["കറി കട്ട്"],
          },
        ]}
        selectedCustomer={null}
        canDiscount
        onClose={vi.fn()}
        onOpenCustomerPicker={vi.fn()}
        onEditItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onSaleCompleted={vi.fn()}
      />,
    );

    const cartTitle = screen.getByText(MALAYALAM_PRODUCT.name);
    expect(cartTitle).toHaveClass("malayalam-text");
    expect(screen.getByText(/കറി കട്ട്/i)).toBeInTheDocument();
    expect(screen.getByTestId("cart-total")).toHaveTextContent("₹570");
  });
});
