import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  test("renders commit, primary, outlined, outlined-primary, outlined-danger, and danger variants", () => {
    const { rerender } = render(<Button variant="commit">Complete Sale</Button>);
    expect(screen.getByRole("button", { name: "Complete Sale" })).toHaveClass(
      "bg-success",
    );

    rerender(<Button variant="primary">Add to cart</Button>);
    expect(screen.getByRole("button", { name: "Add to cart" })).toHaveClass(
      "bg-primary",
    );

    rerender(<Button variant="outlined">Cancel</Button>);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass(
      "border-outline",
    );

    rerender(<Button variant="outlined-primary">Retry</Button>);
    expect(screen.getByRole("button", { name: "Retry" })).toHaveClass(
      "border-primary",
    );

    rerender(<Button variant="outlined-danger">Void sale</Button>);
    expect(screen.getByRole("button", { name: "Void sale" })).toHaveClass(
      "border-danger",
    );

    rerender(<Button variant="danger">Confirm void</Button>);
    expect(screen.getByRole("button", { name: "Confirm void" })).toHaveClass(
      "bg-danger",
    );
  });

  test("supports 48px md and 64px lg touch target classes", () => {
    const { rerender } = render(<Button size="md">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveClass(
      "min-h-touch-min",
    );

    rerender(<Button size="lg">Complete Sale</Button>);
    expect(screen.getByRole("button", { name: "Complete Sale" })).toHaveClass(
      "min-h-[64px]",
    );
  });

  test("links disabledHint via aria-describedby and blocks clicks when disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button
        disabled
        disabledHint="Select a customer for credit"
        onClick={onClick}
      >
        Complete Sale
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Complete Sale" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAccessibleDescription("Select a customer for credit");

    await user.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  test("shows loading state with aria-busy, hides disabledHint, and prevents clicks", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button
        isLoading
        loadingText="Saving..."
        disabledHint="Select a customer for credit"
        onClick={onClick}
      >
        Save
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Saving..." });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(
      screen.queryByText("Select a customer for credit"),
    ).not.toBeInTheDocument();
    await user.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});
