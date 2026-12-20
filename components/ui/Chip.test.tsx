import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Chip } from "./Chip";

describe("Chip", () => {
  test("renders check icon and aria-pressed when selected", () => {
    const { container } = render(<Chip selected>Broiler</Chip>);
    const chip = screen.getByRole("button", { name: "Broiler" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip).toHaveClass("bg-primary");
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  test("uses outline border when unselected and fires onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Chip selected={false} onClick={onClick}>
        Country
      </Chip>,
    );

    const chip = screen.getByRole("button", { name: "Country" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip).toHaveClass("border-outline");

    await user.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test("respects disabled state", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Chip disabled onClick={onClick}>
        Eggs
      </Chip>,
    );

    const chip = screen.getByRole("button", { name: "Eggs" });
    expect(chip).toBeDisabled();
    await user.click(chip);
    expect(onClick).not.toHaveBeenCalled();
  });
});

