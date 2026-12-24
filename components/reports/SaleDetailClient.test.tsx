import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SaleDetailClient } from "./SaleDetailClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const BASE_SALE = {
  sale: {
    id: "sale-123456",
    billNo: 12,
    billNumber: "B-000012",
    createdAt: "2026-12-20T05:00:00Z",
    staffName: "Arun",
    customerId: "cust-1",
    customerName: "Rahim Hotel",
    paymentMode: "credit" as const,
    subtotalPaise: 85000,
    discountPaise: 0,
    totalPaise: 85000,
    paidPaise: 40000,
    duePaise: 45000,
    voidedAt: null,
    voidedByName: null,
    voidReason: null,
    items: [
      {
        id: "i1",
        productName: "Broiler Chicken",
        unit: "kg" as const,
        unitPricePaise: 22000,
        quantity: 2000,
        lineTotalPaise: 44000,
        variants: ["Skinless"],
      },
    ],
  },
  notFound: false,
  error: null,
};

describe("SaleDetailClient and VoidSaleSheet", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("hides Void sale button when user lacks void permission", () => {
    render(
      <SaleDetailClient
        initialData={BASE_SALE}
        canVoid={false}
        currentStaffName="Meera"
        serverNowIso="2026-12-20T10:00:00+05:30"
      />,
    );

    expect(
      screen.queryByRole("button", { name: "Void sale" }),
    ).not.toBeInTheDocument();
  });

  it("requires a reason, warns about debit reversal, and voids sale via API", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          saleId: "sale-123456",
          voidedAt: "2026-12-20T10:30:00Z",
          voidedBy: "owner-1",
          voidReason: "Wrong weight",
          reversedDuePaise: 45000,
          customerBalancePaise: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <SaleDetailClient
        initialData={BASE_SALE}
        canVoid
        currentStaffName="Owner"
        serverNowIso="2026-12-20T10:00:00+05:30"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Void sale" }));
    expect(
      screen.getByText("Remove ₹450 from customer's due"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Debit reversal warning/i),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirm void sale" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Enter a reason to void this sale/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wrong weight" }));
    await user.click(screen.getByRole("button", { name: "Confirm void sale" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/This bill is voided/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Removed ₹450 from customer's due\./i),
    ).toBeInTheDocument();
  });

  it("shows plain non-due void warning for cash bills without customer due", async () => {
    const user = userEvent.setup();
    render(
      <SaleDetailClient
        initialData={{
          ...BASE_SALE,
          sale: {
            ...BASE_SALE.sale,
            paymentMode: "cash",
            paidPaise: 85000,
            duePaise: 0,
          },
        }}
        canVoid
        currentStaffName="Owner"
        serverNowIso="2026-12-20T10:00:00+05:30"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Void sale" }));
    expect(
      screen.getByText("Voided bills cannot be restored"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Debit reversal warning/i),
    ).not.toBeInTheDocument();
  });
});

