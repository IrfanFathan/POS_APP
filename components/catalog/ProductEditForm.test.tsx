import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CategorySummary, ProductSummary } from "@/lib/catalog/queries";
import { ProductEditForm } from "./ProductEditForm";

const mockRefresh = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
    push: mockPush,
  }),
}));

const categories: CategorySummary[] = [
  { id: "cat-1", name: "Chicken", sortOrder: 0, isActive: true, productCount: 1 },
];

const existingProduct: ProductSummary = {
  id: "prod-1",
  categoryId: "cat-1",
  categoryName: "Chicken",
  name: "Broiler Chicken",
  unit: "kg",
  pricePaise: 22000,
  variants: ["Skin on"],
  imagePath: null,
  imageUrl: null,
  isActive: true,
};

describe("ProductEditForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("opens price change confirmation sheet when price changes and saves on confirm", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ product: { id: "prod-1", pricePaise: 24000 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={existingProduct}
        canEditPrice
      />,
    );

    const priceInput = screen.getByLabelText("Price in rupees (per kg)");
    await user.clear(priceInput);
    await user.type(priceInput, "240");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      screen.getByRole("dialog", { name: /Change price from ₹220 to ₹240\/kg\?/i }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Confirm price" }));

    await waitFor(() => {
      expect(
        screen.getByText("Product and price updated. History recorded."),
      ).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/products/prod-1",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining('"pricePaise":24000'),
      }),
    );
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("shows read-only price field with owner hint when canEditPrice is false", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ product: { id: "prod-1", pricePaise: 22000 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={existingProduct}
        canEditPrice={false}
      />,
    );

    const readOnlyPrice = screen.getByLabelText("Price in rupees (per kg)");
    expect(readOnlyPrice).toHaveAttribute("readonly");
    expect(
      screen.getByText("Ask the owner to change prices"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByText("Product saved.")).toBeInTheDocument();
    });
    const sentBody = JSON.parse(
      (fetchMock.mock.calls[0]?.[1] as { body: string }).body,
    ) as Record<string, unknown>;
    expect(sentBody.pricePaise).toBeUndefined();
  });
});

