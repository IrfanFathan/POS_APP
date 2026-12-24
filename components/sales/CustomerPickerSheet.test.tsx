import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellCustomer } from "@/lib/sales/queries";
import { CustomerPickerSheet } from "./CustomerPickerSheet";

const customers: SellCustomer[] = [
  {
    id: "cust-1",
    name: "Rahim Hotel",
    phone: "9847012345",
    balancePaise: 120000,
  },
  {
    id: "cust-2",
    name: "Suresh Store",
    phone: null,
    balancePaise: 0,
  },
];

describe("CustomerPickerSheet", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("uses short Search name / phone placeholder beside New customer and filters customers", async () => {
    const user = userEvent.setup();
    render(
      <CustomerPickerSheet
        isOpen
        customers={customers}
        selectedCustomerId={null}
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onCustomerCreated={vi.fn()}
      />,
    );

    const searchInput = screen.getByPlaceholderText("Search name / phone");
    expect(searchInput).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New customer" }),
    ).toBeInTheDocument();

    await user.type(searchInput, "98470");
    expect(screen.getByText("Rahim Hotel")).toBeInTheDocument();
    expect(screen.queryByText("Suresh Store")).not.toBeInTheDocument();
  });

  it("aligns New customer form helper copy with CustomerFormSheet and creates + selects a customer", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onCustomerCreated = vi.fn();
    const onClose = vi.fn();

    const createdCustomer: SellCustomer = {
      id: "cust-3",
      name: "Malabar Mess",
      phone: "9847099999",
      balancePaise: 0,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ customer: createdCustomer }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <CustomerPickerSheet
        isOpen
        customers={customers}
        selectedCustomerId={null}
        onClose={onClose}
        onSelect={onSelect}
        onCustomerCreated={onCustomerCreated}
      />,
    );

    await user.click(screen.getByRole("button", { name: "New customer" }));

    expect(screen.getByLabelText("Customer name")).toHaveAttribute(
      "placeholder",
      "e.g. Rahim Hotel",
    );
    const phoneInput = screen.getByLabelText("Phone number (optional)");
    expect(phoneInput).toHaveAttribute("placeholder", "e.g. 98470 12345");
    expect(
      screen.getByText("Used for WhatsApp bill and balance reminders."),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Customer name"), "Malabar Mess");
    await user.type(phoneInput, "98470 99999");
    await user.click(screen.getByRole("button", { name: /Save & select/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/customers",
        expect.objectContaining({
          method: "POST",
        }),
      );
    });

    expect(onCustomerCreated).toHaveBeenCalledWith(createdCustomer);
    expect(onSelect).toHaveBeenCalledWith(createdCustomer);
    expect(onClose).toHaveBeenCalled();
  });
});
