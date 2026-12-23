import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RemindCustomerSheet } from "./RemindCustomerSheet";

describe("RemindCustomerSheet", () => {
  it("prefills editable message and updates WhatsApp href live", async () => {
    const user = userEvent.setup();
    render(
      <RemindCustomerSheet
        isOpen
        customerName="Rahim Hotel"
        customerPhone="9847012345"
        storeName="Malabar Poultry"
        balancePaise={120000}
        onClose={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText("Message preview") as HTMLTextAreaElement;
    expect(textarea.value).toContain("₹1,200");

    const link = screen.getByRole("link", { name: /Send on WhatsApp/i });
    expect(link.className).toContain("bg-success");
    expect(link.className).toContain("text-on-success");
    expect(link).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/wa\.me\/919847012345\?text=/),
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    await user.clear(textarea);
    expect(
      screen.getByRole("button", { name: /Send on WhatsApp/i }),
    ).toBeDisabled();

    await user.type(textarea, "Gentle reminder please");
    expect(
      screen.getByRole("link", { name: /Send on WhatsApp/i }),
    ).toHaveAttribute(
      "href",
      expect.stringContaining(encodeURIComponent("Gentle reminder please")),
    );
  });

  it("uses custom store reminder template and bill footer when provided", () => {
    render(
      <RemindCustomerSheet
        isOpen
        customerName="Rahim Hotel"
        customerPhone="9847012345"
        storeName="Malabar Poultry"
        balancePaise={158950}
        reminderTemplate="Hi {customer}, please clear {due} due at {store}."
        billFooter="Thank you for your business!"
        onClose={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText("Message preview") as HTMLTextAreaElement;
    expect(textarea.value).toBe(
      "Hi Rahim Hotel, please clear ₹1,589.50 due at Malabar Poultry.\n\nThank you for your business!",
    );
    expect(
      screen.getByRole("link", { name: /Send on WhatsApp/i }),
    ).toHaveAttribute(
      "href",
      expect.stringContaining(encodeURIComponent("please clear ₹1,589.50 due")),
    );
  });

  it("disables send button when no phone number is saved", () => {
    render(
      <RemindCustomerSheet
        isOpen
        customerName="Walk-in Regular"
        customerPhone={null}
        storeName="Malabar Poultry"
        balancePaise={50000}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/No phone number saved for this customer/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Send on WhatsApp/i }),
    ).toBeDisabled();
  });
});

