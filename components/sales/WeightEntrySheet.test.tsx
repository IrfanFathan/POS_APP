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
    const key1Class = screen.getByRole("button", { name: "1" }).className;
    expect(key1Class).toContain("min-h-[64px]");
    expect(key1Class).toContain("compact-keypad-key");
    const addBtnClass = screen.getByRole("button", {
      name: "Add to cart",
    }).className;
    expect(addBtnClass).toContain("min-h-[64px]");
    expect(addBtnClass).toContain("compact-sheet-cta");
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

  it("shows Enter a weight only once in both initial and cleared error states and clears via readout Clear button", async () => {
    const user = userEvent.setup();
    render(
      <WeightEntrySheet
        isOpen
        product={broiler}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    // Initial state: neutral hint once, no alert yet, Clear disabled while empty
    expect(screen.getAllByText("Enter a weight")).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const clearBtn = screen.getByRole("button", { name: "Clear weight" });
    expect(clearBtn).toBeDisabled();
    expect(clearBtn.className).toContain("min-h-touch-min");
    expect(clearBtn.className).toContain("min-w-touch-min");

    // Enter 1.25 kg -> Clear becomes enabled and clears in one tap
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Decimal point" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    expect(clearBtn).toBeEnabled();

    await user.click(clearBtn);

    expect(screen.getByTestId("quantity-display")).toHaveTextContent("0");
    expect(
      screen.getByRole("button", { name: "Add to cart" }),
    ).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a weight");
    expect(screen.getAllByText("Enter a weight")).toHaveLength(1);
  });

  it("supports Amount mode for kg products with whole rupees, live about-grams aria-live region, Rs 10 minimum, and Last: Rs chip", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <WeightEntrySheet
        isOpen
        product={{
          ...broiler,
          quickWeightsG: [250, 500],
          quickAmountsPaise: [10000, 20000],
        }}
        lastEntry={{ entryMode: "amount", quantity: 909, amountPaise: 20000 }}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const amountTab = screen.getByRole("radio", { name: "Amount (₹)" });
    await user.click(amountTab);

    // Whole rupees only: no Decimal point button in Amount mode
    expect(screen.queryByRole("button", { name: "Decimal point" })).not.toBeInTheDocument();

    // Quick amount chips rendered, tapping Last: ₹200 fills ₹200 and live derived ~909g
    const lastAmountChip = screen.getByRole("button", { name: "Last: ₹200" });
    await user.click(lastAmountChip);
    const liveStatus = screen.getByTestId("derived-quantity-live");
    expect(liveStatus).toHaveAttribute("aria-live", "polite");
    expect(liveStatus).toHaveTextContent(/about 909 g/i);
    expect(screen.getByTestId("line-total")).toHaveTextContent("₹200");

    await user.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "prod-1",
        entryMode: "amount",
        amountPaise: 20000,
        quantity: 909,
      }),
    );
  });

  it("enforces Rs 10 minimum in Amount mode and hides chips when override is empty array", async () => {
    const user = userEvent.setup();
    render(
      <WeightEntrySheet
        isOpen
        product={{
          ...broiler,
          quickWeightsG: [],
          quickAmountsPaise: [],
        }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "500g" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Amount (₹)" }));
    expect(screen.queryByRole("button", { name: "₹100" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "5" }));
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(/Minimum ₹10/i);
  });

  it("hides amount-mode Last chip and shows disabled hint when pricePaise is 0", () => {
    render(
      <WeightEntrySheet
        isOpen
        product={{
          ...broiler,
          pricePaise: 0,
        }}
        lastEntry={{ entryMode: "amount", quantity: 909, amountPaise: 20000 }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(
      screen.getByText("Set a price per kg to bill by amount"),
    ).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Entry mode" })).toHaveAttribute(
      "aria-describedby",
    );
    expect(screen.getByRole("radio", { name: "Amount (₹)" })).toBeDisabled();
    expect(
      screen.getByTestId("quantity-display").parentElement,
    ).toHaveAttribute("aria-live", "polite");
    expect(screen.getByTestId("line-total").parentElement).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(
      screen.queryByRole("button", { name: /Last: ₹200/i }),
    ).not.toBeInTheDocument();
  });
});

