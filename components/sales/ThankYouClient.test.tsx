import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SaleReceipt } from "@/lib/sales/queries";
import { ThankYouClient } from "./ThankYouClient";

const creditReceipt: SaleReceipt = {
  id: "f0000000-0000-4000-8000-000000000099",
  billNo: 12,
  billNumber: "B-000012",
  storeName: "Malabar Poultry",
  billFooter: "Fresh daily!",
  whatsappTemplate: "",
  staffName: "Arun",
  customerId: "cust-1",
  customerName: "Rahim Hotel",
  customerPhone: "9847011223",
  customerBalancePaise: 170000,
  paymentMode: "split",
  subtotalPaise: 73900,
  discountPaise: 0,
  totalPaise: 73900,
  paidPaise: 28900,
  duePaise: 45000,
  createdAt: "2026-12-20T05:00:00Z",
  items: [],
};

describe("ThankYouClient", () => {
  it("shows due card and enabled WhatsApp link for customer with phone", () => {
    render(<ThankYouClient receipt={creditReceipt} />);

    expect(screen.getByText("Sale complete")).toBeInTheDocument();
    expect(screen.getByText("Due ₹450")).toBeInTheDocument();
    expect(screen.getByText("New balance: ₹1,700 due")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Send bill on WhatsApp/i }),
    ).toHaveAttribute("href", expect.stringContaining("https://wa.me/919847011223"));
    const waLink = screen.getByRole("link", { name: /Send bill on WhatsApp/i });
    expect(waLink.className).toContain("border-success");
    expect(waLink.className).toContain("text-success");
    expect(waLink.className).not.toContain("bg-success ");

    const newSaleLink = screen.getByRole("link", { name: "New Sale" });
    expect(newSaleLink).toHaveAttribute("href", "/sell");
    expect(newSaleLink.className).toContain("bg-primary");
  });

  it("shows balance unavailable message instead of ₹0 when balance fetch fails", () => {
    render(
      <ThankYouClient
        receipt={{
          ...creditReceipt,
          customerBalancePaise: null,
        }}
      />,
    );

    expect(
      screen.getByText("Balance unavailable right now"),
    ).toBeInTheDocument();
  });

  it("renders uppercase UPI payment mode pill and uppercase IST time without capitalize bug", () => {
    render(
      <ThankYouClient
        receipt={{
          ...creditReceipt,
          paymentMode: "upi",
          duePaise: 0,
          createdAt: "2026-12-23T05:35:00Z",
        }}
      />,
    );

    const modeBadge = screen.getByText("UPI");
    expect(modeBadge).toBeInTheDocument();
    expect(modeBadge.className).not.toContain("capitalize");
    expect(screen.getByText(/Bill B-000012 • 11:05 AM/)).toBeInTheDocument();
  });

  it("includes custom store thank-you WhatsApp template in the bill link when configured", () => {
    render(
      <ThankYouClient
        receipt={{
          ...creditReceipt,
          whatsappTemplate: "Thanks {customer} from {store}! Total {total}.",
        }}
      />,
    );

    const waLink = screen.getByRole("link", { name: /Send bill on WhatsApp/i });
    const href = waLink.getAttribute("href") ?? "";
    expect(decodeURIComponent(href)).toContain(
      "Thanks Rahim Hotel from Malabar Poultry! Total ₹739.",
    );
  });

  it("disables WhatsApp with hint when customer has no phone saved", () => {
    render(
      <ThankYouClient
        receipt={{
          ...creditReceipt,
          customerPhone: null,
          duePaise: 0,
        }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Send bill on WhatsApp" }),
    ).toBeDisabled();
    expect(screen.getByText("No phone number saved")).toBeInTheDocument();
  });

  it("uses full-width footer bar with centered inner container for tablet viewports", () => {
    const { container } = render(<ThankYouClient receipt={creditReceipt} />);

    const outerWrapper = container.firstElementChild as HTMLElement;
    expect(outerWrapper.className).toContain("md:max-w-3xl");
    expect(outerWrapper.className).toContain("lg:max-w-5xl");

    const footer = screen.getByRole("contentinfo");
    expect(footer.className).toContain("w-full");
    expect(footer.className).not.toContain("max-w-md");

    const footerInner = footer.firstElementChild as HTMLElement;
    expect(footerInner.className).toContain("max-w-md");
    expect(footerInner.className).toContain("md:max-w-lg");
  });
});

