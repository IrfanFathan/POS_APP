import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InvoiceData } from "@/lib/invoice/template";
import { InvoicePrintActions } from "./InvoicePrintActions";
import { InvoiceTemplate } from "./InvoiceTemplate";

const SAMPLE_INVOICE: InvoiceData = {
  billNumber: "B-000019",
  createdAt: "2026-12-25T05:30:00Z",
  storeName: "മലബാർ ചിക്കൻ (Malabar Poultry)",
  storeAddress: "Kozhikode, Kerala",
  storePhone: "9847000001",
  billHeader: "Fresh Daily",
  billFooter: "നന്ദി! Visit again.",
  staffName: "Ameen",
  customerName: "Rahim ഹോട്ടൽ",
  customerPhone: "9847011223",
  customerBalancePaise: 45000,
  paymentMode: "split",
  subtotalPaise: 57000,
  discountPaise: 2000,
  totalPaise: 55000,
  paidPaise: 10000,
  duePaise: 45000,
  items: [
    {
      id: "i1",
      productName: "നാടൻ കോഴി (Country Chicken)",
      unit: "kg",
      unitPricePaise: 38000,
      quantity: 1500,
      lineTotalPaise: 57000,
      variants: ["കറി കട്ട്"],
    },
  ],
};

describe("InvoiceTemplate and InvoicePrintActions", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders mixed Malayalam & English invoice details, branding, calculations, and footer", () => {
    render(<InvoiceTemplate invoice={SAMPLE_INVOICE} paperSize="a4" />);

    const card = screen.getByTestId("canonical-invoice");
    expect(card).toHaveClass("malayalam-text", "invoice-print-surface");
    expect(card).toHaveAttribute("data-paper-size", "a4");

    const storeNames = screen.getAllByText("മലബാർ ചിക്കൻ (Malabar Poultry)");
    expect(storeNames.length).toBeGreaterThanOrEqual(1);
    expect(storeNames[0]).toHaveClass("malayalam-text");
    expect(screen.getByText("B-000019")).toBeInTheDocument();
    expect(screen.getByText("Rahim ഹോട്ടൽ")).toHaveClass("malayalam-text");
    expect(
      screen.getByText("നാടൻ കോഴി (Country Chicken)"),
    ).toHaveClass("malayalam-text");
    expect(screen.getByText("കറി കട്ട്")).toHaveClass("malayalam-text");
    expect(screen.getByText("1.5 kg")).toBeInTheDocument();
    expect(screen.getByText("₹380/kg")).toBeInTheDocument();
    expect(screen.getByText("₹550")).toBeInTheDocument();
    expect(screen.getByText("-₹20")).toBeInTheDocument();
    expect(screen.getByText("₹100")).toBeInTheDocument();
    expect(screen.getByText("Due this bill")).toBeInTheDocument();
    expect(screen.getByText("നന്ദി! Visit again.")).toHaveClass(
      "malayalam-text",
    );
  });

  it("supports switching paper size (A4 / 80mm / 58mm) and triggers browser Print / Save PDF", async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    render(<InvoicePrintActions invoice={SAMPLE_INVOICE} />);

    await user.click(screen.getByRole("button", { name: "80 mm" }));
    expect(document.documentElement.dataset.paperSize).toBe("80mm");
    expect(window.localStorage.getItem("pos:invoice-paper-size")).toBe("80mm");

    await user.click(screen.getByRole("button", { name: "58 mm" }));
    expect(document.documentElement.dataset.paperSize).toBe("58mm");

    await user.click(screen.getByRole("button", { name: /Print \/ Save PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    printSpy.mockRestore();
  });
});

