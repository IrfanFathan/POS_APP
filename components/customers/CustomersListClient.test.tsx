import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CustomersListClient } from "./CustomersListClient";

const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

const SAMPLE = [
  {
    id: "c1",
    name: "Rahim Hotel",
    phone: "9847012345",
    notes: "",
    balancePaise: 120000,
  },
  {
    id: "c2",
    name: "Malabar Catering",
    phone: "9847055112",
    notes: "",
    balancePaise: 640000,
  },
  {
    id: "c3",
    name: "Suresh Catering",
    phone: null,
    notes: "",
    balancePaise: 0,
  },
];

describe("CustomersListClient", () => {
  it("shows total due summary and sorts highest due first", () => {
    render(
      <CustomersListClient initialCustomers={SAMPLE} initialError={null} />,
    );

    expect(
      screen.getByText("Total due ₹7,600 from 2 customers"),
    ).toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveTextContent("Malabar Catering");
    expect(links[1]).toHaveTextContent("Rahim Hotel");
    expect(links[2]).toHaveTextContent("Suresh Catering");
  });

  it("filters by Has due, Paid up, and search query", async () => {
    const user = userEvent.setup();
    render(
      <CustomersListClient initialCustomers={SAMPLE} initialError={null} />,
    );

    await user.click(screen.getByRole("button", { name: "Has due" }));
    expect(screen.queryByText("Suresh Catering")).not.toBeInTheDocument();
    expect(screen.getByText("Rahim Hotel")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Paid up" }));
    expect(screen.getByText("Suresh Catering")).toBeInTheDocument();
    expect(screen.queryByText("Rahim Hotel")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    await user.type(
      screen.getByLabelText("Search customers by name or phone"),
      "55112",
    );
    expect(screen.getByText("Malabar Catering")).toBeInTheDocument();
    expect(screen.queryByText("Rahim Hotel")).not.toBeInTheDocument();
  });

  it("shows empty state and error retry state", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <CustomersListClient initialCustomers={[]} initialError={null} />,
    );
    expect(screen.getByText("No customers yet")).toBeInTheDocument();

    rerender(
      <CustomersListClient
        initialCustomers={[]}
        initialError="Could not load customers."
      />,
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("exposes aria-label='Add customer' on header Add button and clips Malayalam avatars", async () => {
    const user = userEvent.setup();
    render(
      <CustomersListClient
        initialCustomers={[
          {
            id: "c-ml",
            name: "രാജേഷ് ഹോട്ടൽ",
            phone: "9847011223",
            notes: "",
            balancePaise: 50000,
          },
        ]}
        initialError={null}
      />,
    );

    const avatar = screen.getByText("രാ");
    expect(avatar).toHaveClass("h-11", "w-11", "rounded-full", "overflow-hidden");

    const addButton = screen.getByRole("button", { name: "Add customer" });
    expect(addButton).toHaveTextContent("Add");
    await user.click(addButton);
    expect(
      screen.getByRole("dialog", { name: "Add customer" }),
    ).toBeInTheDocument();
  });
});

