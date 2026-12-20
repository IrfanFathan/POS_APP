import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileClient } from "./ProfileClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const sampleStaff = {
  name: "Arun Kumar",
  phone: "9447177889",
  role: "cashier" as const,
  storeName: "Malabar Poultry",
};

describe("ProfileClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("renders profile details and validates Change PIN inputs", async () => {
    const user = userEvent.setup();
    render(<ProfileClient staff={sampleStaff} />);

    expect(screen.getByText("Arun Kumar")).toBeInTheDocument();
    expect(screen.getByText("Cashier")).toBeInTheDocument();
    expect(screen.getByText("+91 9447177889")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Change PIN" }));
    expect(
      screen.getByRole("dialog", { name: "Change PIN" }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Current PIN"), "1234");
    await user.type(screen.getByLabelText("New 4-digit PIN"), "1234");
    await user.type(screen.getByLabelText("Confirm new PIN"), "1234");
    await user.click(screen.getByRole("button", { name: "Save PIN" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a different PIN from your current PIN.",
    );

    const newPinInput = screen.getByLabelText("New 4-digit PIN");
    const confirmInput = screen.getByLabelText("Confirm new PIN");
    await user.clear(newPinInput);
    await user.type(newPinInput, "5678");
    await user.clear(confirmInput);
    await user.type(confirmInput, "9999");
    await user.click(screen.getByRole("button", { name: "Save PIN" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "New PINs do not match.",
    );
  });

  it("shows wrong current PIN error, handles Retry, and succeeds", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Current PIN is incorrect.",
            code: "INVALID_CURRENT_PIN",
          }),
          { status: 401, headers: { "content-type": "application/json" } },
        ),
      )
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(<ProfileClient staff={sampleStaff} />);

    await user.click(screen.getByRole("button", { name: "Change PIN" }));
    await user.type(screen.getByLabelText("Current PIN"), "1111");
    await user.type(screen.getByLabelText("New 4-digit PIN"), "5678");
    await user.type(screen.getByLabelText("Confirm new PIN"), "5678");
    await user.click(screen.getByRole("button", { name: "Save PIN" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Current PIN is incorrect.",
      );
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Current PIN")).toHaveFocus();
    });

    await user.clear(screen.getByLabelText("Current PIN"));
    await user.type(screen.getByLabelText("Current PIN"), "1234");
    await user.click(screen.getByRole("button", { name: "Save PIN" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Network error. Could not update PIN.",
      );
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("PIN updated.")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      screen.queryByRole("dialog", { name: "Change PIN" }),
    ).not.toBeInTheDocument();
  });

  it("clears sensitive PIN inputs when sheet is closed and reopened", async () => {
    const user = userEvent.setup();
    render(<ProfileClient staff={sampleStaff} />);

    await user.click(screen.getByRole("button", { name: "Change PIN" }));
    await user.type(screen.getByLabelText("Current PIN"), "1234");
    await user.type(screen.getByLabelText("New 4-digit PIN"), "5678");
    await user.type(screen.getByLabelText("Confirm new PIN"), "5678");

    await user.click(screen.getByRole("button", { name: "Close sheet" }));
    await user.click(screen.getByRole("button", { name: "Change PIN" }));

    expect(screen.getByLabelText("Current PIN")).toHaveValue("");
    expect(screen.getByLabelText("New 4-digit PIN")).toHaveValue("");
    expect(screen.getByLabelText("Confirm new PIN")).toHaveValue("");
  });
});

