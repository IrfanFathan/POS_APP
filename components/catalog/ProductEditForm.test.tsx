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
  pricingBasis: null,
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
      screen.getByRole("dialog", {
        name: /Change price from ₹220\/kg to ₹240\/kg\?/i,
      }),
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

  it("deduplicates variant chips case-insensitively keeping canonical saved casing, uses plain copy, and constrains tablet width", async () => {
    const user = userEvent.setup();
    const productWithSavedCasing: ProductSummary = {
      ...existingProduct,
      variants: ["Skinless", "Curry Cut", "Biriyani Cut"],
    };

    const { container } = render(
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={productWithSavedCasing}
        canEditPrice
      />,
    );

    const form = container.querySelector("form");
    expect(form).toHaveClass("max-w-2xl", "mx-auto", "w-full");

    expect(screen.getByPlaceholderText("e.g. Broiler Chicken")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Show on Sale screen" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Active on POS")).not.toBeInTheDocument();

    const curryCutChips = screen.getAllByRole("button", { name: /^curry cut$/i });
    expect(curryCutChips).toHaveLength(1);
    expect(curryCutChips[0]).toHaveTextContent("Curry Cut");
    expect(curryCutChips[0]).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Biriyani Cut" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Unselecting keeps canonical saved casing on the chip
    await user.click(curryCutChips[0]!);
    expect(
      screen.getByRole("button", { name: "Curry Cut" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("prompts confirmation when toggling Use store defaults ON clears custom quick options, and allows manager without edit_price to customize", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ product: { id: "prod-1", pricePaise: 22000 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const customProduct: ProductSummary = {
      ...existingProduct,
      useStoreQuickDefaults: false,
      quickWeightsG: [250, 500],
      quickAmountsPaise: [15000],
      quickCounts: null,
    };

    render(
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={customProduct}
        storeQuickDefaults={{
          quickWeightsG: [100, 200, 250, 500, 1000, 2000],
          quickAmountsPaise: [10000, 20000, 50000],
          quickCounts: [1, 6, 12, 30],
        }}
        canEditPrice={false}
      />,
    );

    const defaultsSwitch = screen.getByRole("switch", {
      name: /Use store defaults/i,
    });
    expect(defaultsSwitch).toHaveAttribute("aria-checked", "false");

    await user.click(defaultsSwitch);
    const confirmDialog = screen.getByRole("dialog", {
      name: /Clear custom quick options/i,
    });
    await user.click(
      withinConfirmOrDoc(confirmDialog, "Clear & use store defaults"),
    );
    expect(defaultsSwitch).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0]?.[1] as { body: string }).body,
    ) as Record<string, unknown>;
    expect(body.useStoreQuickDefaults).toBe(true);
    expect(body.quickWeightsG).toBeNull();
    expect(body.quickAmountsPaise).toBeNull();
  });

  it("skips clear confirmation when toggling Use store defaults OFF then ON with zero edits", async () => {
    const user = userEvent.setup();
    render(
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={{
          ...existingProduct,
          useStoreQuickDefaults: true,
        }}
        storeQuickDefaults={{
          quickWeightsG: [100, 200, 250, 500, 1000, 2000],
          quickAmountsPaise: [10000, 20000, 50000],
          quickCounts: [1, 6, 12, 30],
        }}
        canEditPrice
      />,
    );

    const defaultsSwitch = screen.getByRole("switch", {
      name: /Use store defaults/i,
    });
    await user.click(defaultsSwitch);
    expect(defaultsSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(defaultsSwitch);
    expect(
      screen.queryByRole("dialog", { name: /Clear custom quick options/i }),
    ).not.toBeInTheDocument();
    expect(defaultsSwitch).toHaveAttribute("aria-checked", "true");
  });
});

function withinConfirmOrDoc(container: HTMLElement, name: string) {
  const btns = Array.from(container.querySelectorAll("button"));
  const found = btns.find((b) => b.textContent?.includes(name));
  if (!found) throw new Error(`Button "${name}" not found`);
  return found;
}

