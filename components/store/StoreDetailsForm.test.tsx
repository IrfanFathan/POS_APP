import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreDetailsForm } from "./StoreDetailsForm";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const initialStore = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Malabar Poultry",
  address: "Market Road, Kozhikode",
  phone: "04952724455",
  billFooter: "Fresh halal chicken daily.",
  timezone: "Asia/Kolkata",
  defaultPricingBasis: "final_weight" as const,
  orderWarnMinutes: 10,
  orderUrgentMinutes: 20,
};

describe("StoreDetailsForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("keeps Save disabled with hint until fields change, uses accurate copy, cross-links WhatsApp settings, and constrains tablet width", () => {
    const { container } = render(<StoreDetailsForm initialStore={initialStore} />);

    const form = container.querySelector("form");
    expect(form).toHaveClass("max-w-2xl", "mx-auto", "w-full");

    expect(
      screen.queryByText(/Catalog setup/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Shop logo upload is coming in a future update/i),
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Bill footer note")).toBeInTheDocument();
    const whatsappLink = screen.getByRole("link", {
      name: /WhatsApp & bill settings/i,
    });
    expect(whatsappLink).toHaveAttribute("href", "/more/whatsapp");

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("Make a change to save")).toBeInTheDocument();
  });

  it("validates store name and phone before submitting", async () => {
    const user = userEvent.setup();
    render(<StoreDetailsForm initialStore={initialStore} />);

    const nameInput = screen.getByLabelText("Store name");
    await user.clear(nameInput);
    await user.type(nameInput, "   ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter store name.");
    expect(nameInput).toHaveFocus();

    await user.clear(nameInput);
    await user.type(nameInput, "Malabar Poultry");
    const phoneInput = screen.getByLabelText("Phone");
    await user.clear(phoneInput);
    await user.type(phoneInput, "abc1234567890");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a valid phone number (10 to 15 digits).",
    );
    expect(phoneInput).toHaveFocus();
  });

  it("shows 4xx Alert without Retry and clears stale error on edit", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: "Only store owners can edit store details." }),
        { status: 403, headers: { "content-type": "application/json" } },
      ),
    );

    render(<StoreDetailsForm initialStore={initialStore} />);
    const nameInput = screen.getByLabelText("Store name");
    await user.clear(nameInput);
    await user.type(nameInput, "New Name");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Only store owners can edit store details.",
      );
    });
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();

    await user.type(nameInput, " 2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("saves store updates, handles network retry, and refreshes", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            store: {
              ...initialStore,
              name: "Malabar Fresh Poultry",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(<StoreDetailsForm initialStore={initialStore} />);

    const nameInput = screen.getByLabelText("Store name");
    await user.clear(nameInput);
    await user.type(nameInput, "Malabar Fresh Poultry");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Network error. Could not save store details.",
      );
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("Store details saved.")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("renders default quick options section and submits updated quick amounts", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          store: {
            ...initialStore,
            quickAmountsPaise: [10000, 15000, 20000, 50000],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(<StoreDetailsForm initialStore={initialStore} />);
    const amountInput = screen.getByLabelText("Add quick amount (₹)");
    await user.type(amountInput, "150");
    await user.click(screen.getByRole("button", { name: "Add amount" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0]?.[1] as { body: string }).body,
    ) as { quickAmountsPaise?: number[] };
    expect(body.quickAmountsPaise).toEqual([10000, 15000, 20000, 50000]);
  });
});

