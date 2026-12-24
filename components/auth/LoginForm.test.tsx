import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { mockPush, mockRefresh } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

import { LoginForm } from "./LoginForm";

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("validates phone and PIN before calling API", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Enter a valid 10-digit mobile number/i,
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Phone number"), "9847000001");
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/4-digit PIN/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("supports keypad Backspace and Clear and sends normalized payload", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ redirectTo: "/sell" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginForm />);

    await user.type(screen.getByLabelText("Phone number"), "+91 98470 00001");
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "Backspace" }));
    expect(screen.getByText("1 of 4 PIN digits entered")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("0 of 4 PIN digits entered")).toBeInTheDocument();

    for (const d of ["4", "3", "2", "1"]) {
      await user.click(screen.getByRole("button", { name: d }));
    }
    await user.click(screen.getByRole("button", { name: "Login" }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/sell");
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/pin-login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: "9847000001", pin: "4321" }),
    });
  });

  test("shows wrong-PIN alert on 401/429 and clears entered PIN", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Wrong phone or PIN.",
            code: "INVALID_CREDENTIALS",
          }),
          { status: 401 },
        ),
      ),
    );

    render(<LoginForm />);

    await user.type(screen.getByLabelText("Phone number"), "9847000001");
    for (const d of ["1", "2", "3", "4"]) {
      await user.click(screen.getByRole("button", { name: d }));
    }

    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Wrong phone or PIN.",
    );
    expect(screen.getByText("0 of 4 PIN digits entered")).toBeInTheDocument();
  });

  test("shows inactive account banner on 403 INACTIVE", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Your account is turned off. Ask the owner",
            code: "INACTIVE",
          }),
          { status: 403 },
        ),
      ),
    );

    render(<LoginForm />);
    await user.type(screen.getByLabelText("Phone number"), "9847000003");
    for (const d of ["1", "2", "3", "4"]) {
      await user.click(screen.getByRole("button", { name: d }));
    }
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your account is turned off. Ask the owner",
    );
  });

  test("shows network ErrorRetry on network/500 failure and retries on click", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "Cannot reach server. Check your internet." }),
          { status: 500 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ redirectTo: "/sell" }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginForm />);
    await user.type(screen.getByLabelText("Phone number"), "9847000001");
    for (const d of ["1", "2", "3", "4"]) {
      await user.click(screen.getByRole("button", { name: d }));
    }
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Cannot reach server/i,
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/sell");
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  test("renders neutral Forgot PIN helper copy and compact keypad spacing", () => {
    render(<LoginForm />);

    const forgotPin = screen.getByText("Forgot PIN? Ask the owner");
    expect(forgotPin).toHaveClass("text-on-surface-variant");
    expect(forgotPin).not.toHaveClass("text-primary");

    expect(
      screen.getByRole("link", { name: "New store? Set up owner account" }),
    ).toHaveAttribute("href", "/signup");

    const keypad = screen.getByRole("group", { name: "PIN keypad" });
    expect(keypad).toHaveClass("gap-xs");
  });
});
