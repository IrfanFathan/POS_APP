import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffMemberDetail } from "@/lib/staff/queries";
import { StaffDetailClient } from "./StaffDetailClient";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const cashierDetail: StaffMemberDetail = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
  storeId: "11111111-1111-4111-8111-111111111111",
  name: "Arun Kumar",
  phone: "9447177889",
  role: "cashier",
  canEditPrice: false,
  canVoid: false,
  canDiscount: false,
  canViewReports: false,
  canCreateOrder: true,
  canMarkReady: false,
  canEditOrderWeight: true,
  canCancelOrder: false,
  isActive: true,
  todaySalesPaise: 1812000,
  last7DaysSalesPaise: 11485000,
  recentSales: [],
};

const ownerDetail: StaffMemberDetail = {
  ...cashierDetail,
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  name: "Rasheed K",
  role: "owner",
  canEditPrice: true,
  canVoid: true,
  canDiscount: true,
  canViewReports: true,
  canCreateOrder: true,
  canMarkReady: true,
  canEditOrderWeight: true,
  canCancelOrder: true,
};

describe("StaffDetailClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("formats recent sale times and UPI payment mode without CSS capitalize bugs", () => {
    render(
      <StaffDetailClient
        initialMember={{
          ...ownerDetail,
          recentSales: [
            {
              id: "sale-upi-1",
              customerName: "Rahim Hotel",
              totalPaise: 74500,
              paymentMode: "upi",
              createdAt: "2026-12-23T05:35:00Z", // 11:05 AM IST
            },
          ],
        }}
      />,
    );

    const meta = screen.getByText(/11:05 AM • UPI/);
    expect(meta).toBeInTheDocument();
    expect(meta.className).not.toContain("capitalize");
  });

  it("locks all permission switches on for owners", () => {
    render(<StaffDetailClient initialMember={ownerDetail} />);

    expect(screen.getByText("Owner permissions locked on")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Edit prices/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Void sales/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Give discounts/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /View reports/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Reset PIN" })).not.toBeInTheDocument();
  });

  it("promotes cashier to manager and saves updated permissions", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          staff: {
            role: "manager",
            canEditPrice: true,
            canVoid: false,
            canDiscount: false,
            canViewReports: false,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(<StaffDetailClient initialMember={cashierDetail} />);

    const editPriceSwitch = screen.getByRole("switch", { name: /Edit prices/i });
    expect(editPriceSwitch).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "Manager" }));
    expect(editPriceSwitch).not.toBeDisabled();
    await user.click(editPriceSwitch);

    await user.click(screen.getByRole("button", { name: "Save permissions" }));

    await waitFor(() => {
      expect(screen.getByText("Permissions saved.")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/staff/${cashierDetail.id}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          role: "manager",
          canEditPrice: true,
          canVoid: false,
          canDiscount: false,
          canViewReports: false,
          canCreateOrder: true,
          canMarkReady: false,
          canEditOrderWeight: true,
          canCancelOrder: false,
        }),
      }),
    );
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("submits Reset PIN sheet cleanly", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<StaffDetailClient initialMember={cashierDetail} />);

    await user.click(screen.getByRole("button", { name: "Reset PIN" }));
    expect(
      screen.getByRole("dialog", { name: "Reset staff PIN" }),
    ).toBeInTheDocument();

    const pinInput = screen.getByLabelText("New 4-digit PIN");
    await user.clear(pinInput);
    await user.type(pinInput, "5678");

    await user.click(screen.getByRole("button", { name: "Save new PIN" }));

    await waitFor(() => {
      expect(
        screen.getByText(`Temporary PIN updated for ${cashierDetail.name}.`),
      ).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/staff/${cashierDetail.id}/reset-pin`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ pin: "5678" }),
      }),
    );
  });

  it("opens Deactivate dialog, supports Cancel and Retry recovery, and resets draft state on confirm", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "Store owners cannot be deactivated." }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
      )
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ staff: { id: cashierDetail.id, isActive: false } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(<StaffDetailClient initialMember={cashierDetail} />);

    // Unsaved draft role change should reset to persisted cashier state on deactivate
    await user.click(screen.getByRole("radio", { name: "Manager" }));
    expect(screen.getByRole("radio", { name: "Manager" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Deactivate staff" }));

    expect(
      screen.getByRole("dialog", { name: `Deactivate ${cashierDetail.name}?` }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "They will be logged out immediately. Their past sales stay on record.",
      ),
    ).toBeInTheDocument();

    // Cancel closes dialog without submitting
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.queryByRole("dialog", { name: `Deactivate ${cashierDetail.name}?` }),
    ).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // Reopen, test 4xx Alert (no Retry button)
    await user.click(screen.getByRole("button", { name: "Deactivate staff" }));
    await user.click(screen.getByRole("button", { name: "Deactivate" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Store owners cannot be deactivated.",
      );
    });
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();

    // Next attempt fails with network error -> ErrorRetry shown -> Retry succeeds
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Network error. Could not deactivate staff.",
      );
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          `${cashierDetail.name} has been deactivated and logged out. Their sales history stays on record.`,
        ),
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Cashier" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Cashier" })).toBeChecked();
    expect(screen.getByRole("switch", { name: /Give discounts/i })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Deactivate staff" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reset PIN" }),
    ).not.toBeInTheDocument();
  });
});

