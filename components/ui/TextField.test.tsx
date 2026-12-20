import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { TextField } from "./TextField";

describe("TextField", () => {
  test("associates label with input and accepts typing", async () => {
    const user = userEvent.setup();
    render(<TextField label="Customer name" hint="Optional for walk-in" />);

    const input = screen.getByLabelText("Customer name");
    expect(input).toHaveAccessibleDescription("Optional for walk-in");

    await user.type(input, "Rahim Hotel");
    expect(input).toHaveValue("Rahim Hotel");
  });

  test("announces error with role=alert and suppresses hint ID when both exist", () => {
    render(
      <TextField
        label="Phone number"
        hint="10 digits"
        error="Enter a valid 10-digit phone number"
      />,
    );

    const input = screen.getByLabelText("Phone number");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a valid 10-digit phone number",
    );
    expect(screen.queryByText("10 digits")).not.toBeInTheDocument();
    expect(input).toHaveAccessibleDescription(
      "Enter a valid 10-digit phone number",
    );
  });

  test("supports readOnly and disabled states", () => {
    const { rerender } = render(
      <TextField label="Price per kg" value="₹220" readOnly />,
    );
    expect(screen.getByLabelText("Price per kg")).toHaveAttribute("readonly");

    rerender(<TextField label="Price per kg" value="₹220" disabled />);
    expect(screen.getByLabelText("Price per kg")).toBeDisabled();
  });
});
