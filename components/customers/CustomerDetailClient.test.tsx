import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CustomerDetailData } from "@/lib/customers/queries";
import { CustomerDetailClient } from "./CustomerDetailClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const DUE_DATA: CustomerDetailData = {
  customer: {
    id: "cust-1",
    name: "Rahim Hotel",
    phone: "9847012345",
    notes: "Morning delivery",
    isActive: true,
  },
  storeName: "Malabar Poultry",
  whatsappReminderTemplate: "",
  billFooter: "",
  serverNowIso: "2026-12-20T10:00:00+05:30",
  balancePaise: 120000,
  recomputedBalancePaise: 120000,
  balanceMismatch: false,
  timelineTruncated: false,
  totalEntriesCount: 2,
  hasLastOrder: true,
  lastOrderSaleId: "sale-123",
  timeline: [
    {
      id: "le-2",
      entryType: "debit",
      amountPaise: 45000,
      paymentMode: null,
      note: "Partial credit sale",
      createdAt: "2026-12-20T05:00:00Z",
      staffName: "Arun",
      saleId: "sale-123",
      saleBillNo: 123,
      saleTotalPaise: 85000,
      salePaidPaise: 40000,
      saleDuePaise: 45000,
      saleVoided: false,
      runningBalancePaise: 120000,
    },
    {
      id: "le-1",
      entryType: "payment",
      amountPaise: 50000,
      paymentMode: "upi",
      note: "GPay ref 99",
      createdAt: "2026-12-19T12:00:00Z",
      staffName: "Meera",
      saleId: null,
      saleBillNo: null,
      saleTotalPaise: null,
      salePaidPaise: null,
      saleDuePaise: null,
      saleVoided: false,
      runningBalancePaise: 75000,
    },
  ],
  notFound: false,
  error: null,
};

describe("CustomerDetailClient", () => {
  it("renders balance card, actions, repeat link, and timeline with bill number and running balance", () => {
    render(
      <CustomerDetailClient initialData={DUE_DATA} currentStaffName="Arun" />,
    );

    expect(screen.getByTestId("customer-balance-amount")).toHaveTextContent(
      "₹1,200",
    );
    expect(
      screen.getByRole("button", { name: "Record payment" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Repeat last order" }),
    ).toHaveAttribute("href", "/sell?repeatSale=sale-123&customerId=cust-1");
    expect(
      screen.getByRole("button", { name: "Remind on WhatsApp" }),
    ).toBeEnabled();

    expect(
      screen.getByText("Bill B-000123 • Sale ₹850, paid ₹400, due ₹450"),
    ).toBeInTheDocument();
    expect(screen.getByText("₹1,200 due")).toBeInTheDocument();
    expect(screen.getByText("Payment received ₹500")).toBeInTheDocument();
    expect(screen.getByText("₹750 due")).toBeInTheDocument();
  });

  it("renders bill number on void reversal timeline entries", () => {
    render(
      <CustomerDetailClient
        initialData={{
          ...DUE_DATA,
          timeline: [
            {
              id: "le-3",
              entryType: "reversal",
              amountPaise: 45000,
              paymentMode: null,
              note: "Voided",
              createdAt: "2026-12-20T06:00:00Z",
              staffName: "Owner",
              saleId: "sale-123",
              saleBillNo: 123,
              saleTotalPaise: 85000,
              salePaidPaise: 40000,
              saleDuePaise: 45000,
              saleVoided: true,
              runningBalancePaise: 75000,
            },
          ],
        }}
        currentStaffName="Arun"
      />,
    );

    expect(
      screen.getByText("Bill B-000123 • Void reversal ₹450"),
    ).toBeInTheDocument();
  });

  it("disables Remind on WhatsApp when phone is missing and warns on balance mismatch", () => {
    render(
      <CustomerDetailClient
        initialData={{
          ...DUE_DATA,
          customer: { ...DUE_DATA.customer!, phone: null },
          balanceMismatch: true,
          recomputedBalancePaise: 110000,
          hasLastOrder: false,
          lastOrderSaleId: null,
        }}
        currentStaffName="Arun"
      />,
    );

    expect(
      screen.getByRole("button", { name: "Remind on WhatsApp" }),
    ).toBeDisabled();
    expect(
      screen.getAllByText("No phone number saved").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("button", { name: "Repeat last order" }),
    ).toBeDisabled();
    expect(
      screen.getByText(/Balance check mismatch detected/i),
    ).toBeInTheDocument();
  });
});

