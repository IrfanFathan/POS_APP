import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CategorySummary, ProductSummary } from "@/lib/catalog/queries";
import { ProductsListClient } from "./ProductsListClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

const categories: CategorySummary[] = [
  { id: "cat-1", name: "Chicken", sortOrder: 0, isActive: true, productCount: 1 },
  { id: "cat-2", name: "Eggs", sortOrder: 1, isActive: true, productCount: 1 },
];

const products: ProductSummary[] = [
  {
    id: "prod-1",
    categoryId: "cat-1",
    categoryName: "Chicken",
    name: "Broiler Chicken",
    unit: "kg",
    pricePaise: 22000,
    variants: [],
    imagePath: null,
    imageUrl: null,
    isActive: true,
  },
  {
    id: "prod-2",
    categoryId: "cat-2",
    categoryName: "Eggs",
    name: "Farm Eggs",
    unit: "piece",
    pricePaise: 700,
    variants: [],
    imagePath: null,
    imageUrl: null,
    isActive: true,
  },
];

describe("ProductsListClient", () => {
  it("filters products by category chip and search text", async () => {
    const user = userEvent.setup();
    render(
      <ProductsListClient
        initialCategories={categories}
        initialProducts={products}
        initialError={null}
        canEditPrice
      />,
    );

    expect(screen.getByText("Broiler Chicken")).toBeInTheDocument();
    expect(screen.getByText("Farm Eggs")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add product" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Eggs" }));
    expect(screen.getByText("Farm Eggs")).toBeInTheDocument();
    expect(screen.queryByText("Broiler Chicken")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    await user.type(screen.getByLabelText("Search product name"), "Broiler");
    expect(screen.getByText("Broiler Chicken")).toBeInTheDocument();
    expect(screen.queryByText("Farm Eggs")).not.toBeInTheDocument();
  });

  it("hides Add product link when user lacks edit_price permission", () => {
    render(
      <ProductsListClient
        initialCategories={categories}
        initialProducts={products}
        initialError={null}
        canEditPrice={false}
      />,
    );

    expect(
      screen.queryByRole("link", { name: "Add product" }),
    ).not.toBeInTheDocument();
  });

  it("wraps Malayalam product names inside overflow-safe containers without rem-based min-width", () => {
    render(
      <ProductsListClient
        initialCategories={categories}
        initialProducts={[
          {
            ...products[0]!,
            name: "Broiler Chicken (ബ്രോയിലർ ചിക്കൻ)",
          },
        ]}
        initialError={null}
        canEditPrice
      />,
    );

    const productTitle = screen.getByText("Broiler Chicken (ബ്രോയിലർ ചിക്കൻ)");
    expect(productTitle.className).toContain("break-words");

    const rowLink = productTitle.closest("a");
    expect(rowLink?.className).not.toContain("min-w-[10.5rem]");
  });
});

