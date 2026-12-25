import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppSettingsForm } from "./WhatsAppSettingsForm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe("WhatsAppSettingsForm", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("updates live preview and saves via PATCH /api/store/whatsapp", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ settings: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const { container } = render(
      <WhatsAppSettingsForm
        initialData={{
          storeName: "Malabar Poultry",
          billFooter: "Visit again!",
          whatsappTemplate: "Hi {customer} total {total}",
          whatsappReminderTemplate: "Due {due} at {store}",
          whatsappReadyTemplate: "Order {token} ready",
          whatsappAskBeforeSend: true,
          error: null,
        }}
      />,
    );

    const form = container.querySelector("form");
    expect(form).toHaveClass("max-w-2xl", "mx-auto", "w-full");

    expect(screen.getByTestId("thanks-preview")).toHaveTextContent(
      "Hi Rahim Hotel total ₹850",
    );
    expect(screen.getByTestId("remind-preview")).toHaveTextContent(
      "Due ₹1,200 at Malabar Poultry",
    );

    const thanksField = screen.getByLabelText("Thank-you message template");
    await user.clear(thanksField);
    await user.type(thanksField, "Thanks {{customer}}");

    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("WhatsApp and bill settings saved."),
    ).toBeInTheDocument();
  });
});

