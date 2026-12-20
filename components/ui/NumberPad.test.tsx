import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { NumberPad } from "./NumberPad";

describe("NumberPad", () => {
  test("renders 64px keys with outline border and emits digits, decimal, and backspace", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    const onDecimal = vi.fn();
    const onBackspace = vi.fn();

    render(
      <NumberPad
        onDigit={onDigit}
        onDecimal={onDecimal}
        onBackspace={onBackspace}
      />,
    );

    const key5 = screen.getByRole("button", { name: "5" });
    expect(key5).toHaveClass("min-h-[64px]", "border-outline");

    await user.click(key5);
    await user.click(screen.getByRole("button", { name: "Decimal point" }));
    await user.click(screen.getByRole("button", { name: "0" }));
    await user.click(screen.getByRole("button", { name: "Backspace" }));

    expect(onDigit).toHaveBeenNthCalledWith(1, "5");
    expect(onDigit).toHaveBeenNthCalledWith(2, "0");
    expect(onDecimal).toHaveBeenCalledTimes(1);
    expect(onBackspace).toHaveBeenCalledTimes(1);
  });

  test("supports clear leftKey and disabled styling", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();

    const { rerender } = render(
      <NumberPad
        leftKey="clear"
        onDigit={vi.fn()}
        onBackspace={vi.fn()}
        onClear={onClear}
      />,
    );

    const clearBtn = screen.getByRole("button", { name: "Clear" });
    expect(clearBtn).toHaveClass("text-primary");
    await user.click(clearBtn);
    expect(onClear).toHaveBeenCalledTimes(1);

    rerender(
      <NumberPad
        leftKey="clear"
        disabled
        onDigit={vi.fn()}
        onBackspace={vi.fn()}
      />,
    );
    const disabledClearBtn = screen.getByRole("button", { name: "Clear" });
    expect(disabledClearBtn).toBeDisabled();
    expect(disabledClearBtn).not.toHaveClass("text-primary");
    expect(disabledClearBtn).toHaveClass("border-outline-variant");
  });
});
