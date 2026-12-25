import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffMemberSummary } from "@/lib/staff/queries";
import { StaffListClient } from "./StaffListClient";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const sampleMembers: StaffMemberSummary[] = [
  {
    id: "staff-1",
    storeId: "store-1",
    name: "Rasheed K",
    phone: "9847000001",
    role: "owner",
    canEditPrice: true,
    canVoid: true,
    canDiscount: true,
    canViewReports: true,
    canCreateOrder: true,
    canMarkReady: true,
    canEditOrderWeight: true,
    canCancelOrder: true,
    isActive: true,
    todaySalesPaise: 0,
  },
  {
    id: "staff-2",
    storeId: "store-1",
    name: "Arun Kumar",
    phone: "9447177889",
    role: "cashier",
    canEditPrice: false,
    canVoid: false,
    canDiscount: true,
    canViewReports: false,
    canCreateOrder: true,
    canMarkReady: false,
    canEditOrderWeight: true,
    canCancelOrder: false,
    isActive: true,
    todaySalesPaise: 1812000,
  },
  {
    id: "staff-3",
    storeId: "store-1",
    name: "Sajith P",
    phone: "9447100099",
    role: "cashier",
    canEditPrice: false,
    canVoid: false,
    canDiscount: false,
    canViewReports: false,
    canCreateOrder: true,
    canMarkReady: false,
    canEditOrderWeight: true,
    canCancelOrder: false,
    isActive: false,
    todaySalesPaise: 0,
  },
];

describe("StaffListClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("filters staff by search text and status chips", async () => {
    const user = userEvent.setup();
    render(<StaffListClient initialMembers={sampleMembers} initialError={null} />);

    expect(screen.getByText("Rasheed K")).toBeInTheDocument();
    expect(screen.getByText("Arun Kumar")).toBeInTheDocument();
    expect(screen.getByText("Sajith P")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Inactive" }));
    expect(screen.getByText("Sajith P")).toBeInTheDocument();
    expect(screen.queryByText("Arun Kumar")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    await user.type(
      screen.getByLabelText("Search staff name or phone"),
      "9447177889",
    );
    expect(screen.getByText("Arun Kumar")).toBeInTheDocument();
    expect(screen.queryByText("Rasheed K")).not.toBeInTheDocument();
  });

  it("renders Retry banner when initialError is set", async () => {
    const user = userEvent.setup();
    render(
      <StaffListClient
        initialMembers={[]}
        initialError="Could not load staff list. Try again."
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load staff list. Try again.",
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("opens Invite staff sheet and appends created staff on submit", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          staff: {
            id: "staff-4",
            storeId: "store-1",
            name: "Karthik S",
            phone: "9847011223",
            role: "cashier",
            canEditPrice: false,
            canVoid: false,
            canDiscount: true,
            canViewReports: false,
            isActive: true,
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    render(<StaffListClient initialMembers={sampleMembers} initialError={null} />);

    await user.click(screen.getByRole("button", { name: "Invite staff" }));

    expect(screen.getByRole("dialog", { name: "Invite staff" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Edit prices/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Void sales/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /View reports/i })).toBeDisabled();

    await user.type(screen.getByLabelText("Staff name"), "Karthik S");
    await user.type(screen.getByLabelText("Phone number"), "9847011223");
    await user.click(screen.getByRole("switch", { name: /Give discounts/i }));
    await user.click(screen.getByRole("button", { name: "Send invite" }));

    await waitFor(() => {
      expect(screen.getByText("Karthik S")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/staff/invite",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockRefresh).toHaveBeenCalled();
  });
});

