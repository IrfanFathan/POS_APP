import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SellProduct } from "@/lib/sales/queries";
import { WeightEntrySheet } from "./WeightEntrySheet";

const broiler: SellProduct = {
  id: "prod-1",
  categoryId: "cat-1",
  name: "Broiler Chicken",
  unit: "kg",
  pricePaise: 22000,
  variants: ["Skinless", "Curry cut"],
  imageUrl: null,
};

describe("WeightEntrySheet", () => {
  it("keeps Add to cart disabled with hint when weight is empty, updates live total, and submits grams", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Add to cart" }),
    ).toBeDisabled();
    expect(screen.getByText("Enter a weight")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Decimal point" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "5" }));

    expect(screen.getByTestId("line-total")).toHaveTextContent("₹275");

    await user.click(screen.getByRole("button", { name: "Skinless" }));
    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "prod-1",
        quantity: 1250,
        variants: ["Skinless"],
      }),
    );
  });

  it("supports quick weight chips and kg/g toggle", async () => {
    const user = userEvent.setup();
    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "500g" }));
    expect(screen.getByTestId("line-total")).toHaveTextContent("₹110");

    await user.click(screen.getByRole("radio", { name: "g" }));
    expect(screen.getByTestId("quantity-display")).toHaveTextContent("500");
  });

  it("uses compact keypad spacing while keeping 64px keys and puts variants after keypad in DOM/mobile order", () => {
    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    const keypad = screen.getByRole("group", { name: /numeric keypad/i });
    expect(keypad.className).toContain("gap-xs");
    expect(screen.getByRole("button", { name: "1" }).className).toContain(
      "min-h-[64px]",
    );
    const variantsGroup = screen.getByRole("group", {
      name: "Cutting and packing options",
    });
    expect(
      Boolean(
        keypad.compareDocumentPosition(variantsGroup) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(variantsGroup.className).not.toContain("order-last");
  });

  it("shows Last weight chip when lastQuantity is provided, fills on tap, and never auto-fills or auto-adds", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        lastQuantity={1500}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    // Must never auto-fill initial display or auto-submit
    expect(screen.getByTestId("quantity-display")).toHaveTextContent("0");
    expect(
      screen.getByRole("button", { name: "Add to cart" }),
    ).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();

    const lastChip = screen.getByRole("button", { name: "Last: 1.5 kg" });
    expect(lastChip).toBeInTheDocument();

    await user.click(lastChip);

    expect(screen.getByTestId("quantity-display")).toHaveTextContent("1.5");
    expect(screen.getByTestId("line-total")).toHaveTextContent("₹330");
    expect(
      screen.getByRole("button", { name: "Add to cart" }),
    ).toBeEnabled();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "g" }));
    expect(screen.getByTestId("quantity-display")).toHaveTextContent("1500");
  });

  it("ignores non-integer lastQuantity values safely without throwing RangeError", () => {
    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        lastQuantity={1.5}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /^Last:/i }),
    ).not.toBeInTheDocument();
  });
});

