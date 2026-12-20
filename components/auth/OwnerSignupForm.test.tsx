import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { OwnerSignupForm } from "./OwnerSignupForm";

describe("OwnerSignupForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("validates Step 1 owner inputs and PIN match before advancing to Step 2", async () => {
    const user = userEvent.setup();
    render(<OwnerSignupForm />);

    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );
    expect(screen.getByText("Enter owner name")).toBeInTheDocument();
    expect(
      screen.getByText("Enter a valid 10-digit mobile number"),
    ).toBeInTheDocument();
    expect(screen.getByText("Enter a 4-digit numeric PIN")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Owner name"), "Rasheed K");
    await user.type(screen.getByLabelText("Phone number"), "9847011223");
    await user.type(screen.getByLabelText("4-digit PIN"), "1234");
    await user.type(screen.getByLabelText("Confirm 4-digit PIN"), "9999");
    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );
    expect(screen.getByText("PINs do not match")).toBeInTheDocument();
  });

  test("completes 2-step signup, preserves back edits, and shows Invite staff card", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ storeId: "s1", staffId: "st1", role: "owner" }),
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<OwnerSignupForm />);

    await user.type(screen.getByLabelText("Owner name"), "Rasheed K");
    await user.type(screen.getByLabelText("Phone number"), "9847011223");
    await user.type(screen.getByLabelText("4-digit PIN"), "1234");
    await user.type(screen.getByLabelText("Confirm 4-digit PIN"), "1234");
    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );

    expect(
      screen.getByRole("heading", { name: "Step 2 of 2" }),
    ).toHaveFocus();

    await user.click(
      screen.getByRole("button", { name: "Back to owner details" }),
    );
    expect(
      screen.getByRole("heading", { name: "Step 1 of 2" }),
    ).toHaveFocus();
    await user.clear(screen.getByLabelText("Phone number"));
    await user.type(screen.getByLabelText("Phone number"), "9847011224");
    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );

    expect(screen.getByLabelText("Store phone")).toHaveValue("9847011224");

    await user.type(screen.getByLabelText("Store name"), "Malabar Poultry");
    await user.type(screen.getByLabelText("Address"), "Kozhikode");

    await user.click(screen.getByRole("button", { name: "Create store" }));

    expect(await screen.findByText("Store created!")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Invite your first staff member" }),
    ).toHaveAttribute("href", "/staff");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/owner-signup",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  test("validates Step 2 store fields and shows ErrorRetry on 409/network failure", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Could not create account with these details. Try logging in.",
          }),
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ storeId: "s1" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<OwnerSignupForm />);

    await user.type(screen.getByLabelText("Owner name"), "Rasheed K");
    await user.type(screen.getByLabelText("Phone number"), "9847011223");
    await user.type(screen.getByLabelText("4-digit PIN"), "1234");
    await user.type(screen.getByLabelText("Confirm 4-digit PIN"), "1234");
    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );

    await user.click(screen.getByRole("button", { name: "Create store" }));
    expect(screen.getByText("Enter store name")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Store name"), "Malabar Poultry");
    await user.click(screen.getByRole("button", { name: "Create store" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Try logging in/i,
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Store created!")).toBeInTheDocument();
  });

  test("shows clear ErrorRetry messages for 503 config errors and network failures", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "SERVER_MISCONFIGURED" }), {
          status: 503,
        }),
      )
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ storeId: "s1" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<OwnerSignupForm />);

    await user.type(screen.getByLabelText("Owner name"), "Rasheed K");
    await user.type(screen.getByLabelText("Phone number"), "9847011223");
    await user.type(screen.getByLabelText("4-digit PIN"), "1234");
    await user.type(screen.getByLabelText("Confirm 4-digit PIN"), "1234");
    await user.click(
      screen.getByRole("button", { name: "Next: Store details" }),
    );
    await user.type(screen.getByLabelText("Store name"), "Malabar Poultry");
    await user.click(screen.getByRole("button", { name: "Create store" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Server setup is temporarily unavailable/i,
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Network error\. Check your connection/i,
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Store created!")).toBeInTheDocument();
  });
});
