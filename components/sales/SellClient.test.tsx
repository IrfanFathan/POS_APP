import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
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

describe("SellClient mobile polish and placeholder rendering", () => {
  it("renders single-line horizontally scrollable category chips on mobile and compact Walk-in bar spacing", async () => {
    const user = userEvent.setup();
    render(
      <SellClient
        initialCategories={[
          { id: "cat-1", name: "Chicken", sortOrder: 0 },
          { id: "cat-2", name: "Eggs", sortOrder: 1 },
        ]}
        initialProducts={[
          {
            id: "prod-1",
            categoryId: "cat-1",
            name: "Broiler Chicken",
            unit: "kg",
            pricePaise: 22000,
            variants: [],
            imageUrl: null,
          },
          {
            id: "prod-2",
            categoryId: "cat-2",
            name: "Farm Eggs",
            unit: "piece",
            pricePaise: 700,
            variants: [],
            imageUrl: null,
          },
        ]}
        initialCustomers={[]}
        initialError={null}
        canDiscount
      />,
    );

    const categoryGroup = screen.getByRole("group", {
      name: "Product categories",
    });
    expect(categoryGroup.className).toContain("flex-nowrap");
    expect(categoryGroup.className).toContain("overflow-x-auto");
    expect(categoryGroup.className).toContain("min-[400px]:flex-wrap");

    const allChip = screen.getByRole("button", { name: "All" });
    expect(allChip.className).toContain("shrink-0");
    expect(allChip.className).toContain("whitespace-nowrap");

    const walkInBtn = screen.getByRole("button", { name: /Walk-in/i });
    expect(walkInBtn.className).toContain("min-h-touch-min");

    await user.click(screen.getByRole("button", { name: "Eggs" }));
    expect(screen.getByText("Farm Eggs")).toBeInTheDocument();
    expect(screen.queryByText("Broiler Chicken")).not.toBeInTheDocument();
  });

  it("renders placeholder images with object-contain p-sm and real product photos with object-cover", () => {
    const { container } = render(
      <SellClient
        initialCategories={[{ id: "cat-1", name: "Chicken", sortOrder: 0 }]}
        initialProducts={[
          {
            id: "prod-no-img",
            categoryId: "cat-1",
            name: "No Photo Bird",
            unit: "kg",
            pricePaise: 22000,
            variants: [],
            imageUrl: null,
          },
          {
            id: "prod-with-img",
            categoryId: "cat-1",
            name: "Photo Bird",
            unit: "kg",
            pricePaise: 25000,
            variants: [],
            imageUrl: "https://example.com/bird.webp",
          },
        ]}
        initialCustomers={[]}
        initialError={null}
        canDiscount
      />,
    );

    const imgs = Array.from(container.querySelectorAll("img"));
    expect(imgs).toHaveLength(2);

    const placeholderImg = imgs[0]!;
    expect(placeholderImg.getAttribute("src")).toBe(PRODUCT_IMAGE_PLACEHOLDER);
    expect(placeholderImg.className).toContain("object-contain");
    expect(placeholderImg.className).toContain("p-sm");
    expect(placeholderImg.className).not.toContain("object-cover");

    const realImg = imgs[1]!;
    expect(realImg.getAttribute("src")).toBe("https://example.com/bird.webp");
    expect(realImg.className).toContain("object-cover");
    expect(realImg.className).not.toContain("object-contain");

    // Broken product photo falls back to placeholder with object-contain p-sm
    fireEvent.error(realImg);
    expect(realImg.getAttribute("src")).toBe(PRODUCT_IMAGE_PLACEHOLDER);
    expect(realImg.className).toContain("object-contain");
    expect(realImg.className).toContain("p-sm");
  });
});

describe("SellClient POS search, persistent cart bar, and card selection feedback", () => {
  it("supports instant English/Malayalam search, displays selected quantity on cards, and renders a persistent cart bar", async () => {
    const user = userEvent.setup();
    window.sessionStorage.clear();

    render(
      <SellClient
        initialCategories={[{ id: "cat-1", name: "Chicken", sortOrder: 0 }]}
        initialProducts={[
          {
            id: "prod-1",
            categoryId: "cat-1",
            name: "Broiler Chicken",
            unit: "kg",
            pricePaise: 22000,
            variants: [],
            imageUrl: null,
          },
          {
            id: "prod-2",
            categoryId: "cat-1",
            name: "നാടൻ കോഴി",
            unit: "kg",
            pricePaise: 38000,
            variants: [],
            imageUrl: null,
          },
        ]}
        initialCustomers={[]}
        initialError={null}
        canDiscount
      />,
    );

    // Persistent cart bar shown when empty
    expect(screen.getByTestId("cartbar-total")).toHaveTextContent("₹0");
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();

    // Search filters by Malayalam text and resets cleanly
    const searchInput = screen.getByLabelText("Search products");
    await user.type(searchInput, "നാടൻ");
    expect(screen.getByText("നാടൻ കോഴി")).toBeInTheDocument();
    expect(screen.queryByText("Broiler Chicken")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Clear product search" }),
    );
    expect(screen.getByText("Broiler Chicken")).toBeInTheDocument();

    // Add 500g Broiler Chicken and verify card badge + line total + persistent bar Checkout
    await user.click(screen.getByRole("button", { name: /Broiler Chicken/i }));
    await user.click(screen.getByRole("button", { name: "500g" }));
    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    expect(screen.getByTestId("cartbar-total")).toHaveTextContent("₹110");
    expect(
      screen.getByRole("button", { name: /Checkout/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/In cart: 500g, ₹110/i),
    ).toBeInTheDocument();

    // Re-opening warns inside WeightEntrySheet that 500g is already in the cart
    await user.click(screen.getByRole("button", { name: /Broiler Chicken/i }));
    expect(screen.getByText(/₹220\/kg • In cart: 500g/i)).toBeInTheDocument();
  });

  it("renders friendly system update alert with Retry when initialError is system update", () => {
    render(
      <SellClient
        initialCategories={[]}
        initialProducts={[]}
        initialCustomers={[]}
        initialError="System update in progress, please try again in a minute"
        canDiscount={false}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "System update in progress, please try again in a minute",
    );
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });
});

