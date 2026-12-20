import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { ErrorRetry } from "./ErrorRetry";

describe("ErrorRetry", () => {
  test("renders alert message and outlined primary Retry button", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <ErrorRetry
        message="Could not reach the server. Check your connection."
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the server. Check your connection.",
    );

    const retryBtn = screen.getByRole("button", { name: "Retry" });
    expect(retryBtn).toHaveClass("border-primary");
    expect(retryBtn).not.toHaveClass("bg-danger");

    await user.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

