import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecordPaymentSheet } from "./RecordPaymentSheet";

describe("RecordPaymentSheet", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("prefills full due amount and records payment via API", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          entry: {
            id: "entry-1",
            amountPaise: 60000,
            paymentMode: "upi",
            note: "GPay",
            createdAt: "2026-12-20T10:00:00Z",
          },
          customerBalancePaise: 60000,
          replayed: false,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    const onRecorded = vi.fn();

    render(
      <RecordPaymentSheet
        isOpen
        customerId="cust-1"
        customerName="Rahim Hotel"
        currentBalancePaise={120000}
        onClose={vi.fn()}
        onRecorded={onRecorded}
      />,
    );

    expect(screen.getByLabelText("Payment amount in rupees")).toHaveValue("1200");

    await user.click(screen.getByRole("button", { name: "Half (₹600)" }));
    expect(screen.getByLabelText("Payment amount in rupees")).toHaveValue("600");

    await user.click(screen.getByRole("button", { name: "UPI" }));
    await user.type(
      screen.getByPlaceholderText("Optional note (e.g. GPay ref)"),
      "GPay",
    );
    await user.click(screen.getByRole("button", { name: "Save payment" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    const parsedBody = JSON.parse(String(init?.body)) as {
      amountPaise: number;
      paymentMode: string;
      note: string;
      idempotencyKey?: string;
    };
    expect(parsedBody.amountPaise).toBe(60000);
    expect(parsedBody.paymentMode).toBe("upi");
    expect(parsedBody.note).toBe("GPay");
    expect(parsedBody.idempotencyKey).toBeTruthy();
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("shows advance warning and blocks save until confirmed when exceeding balance", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          entry: {
            id: "entry-2",
            amountPaise: 150000,
            paymentMode: "cash",
            note: "",
            createdAt: "2026-12-20T10:00:00Z",
          },
          customerBalancePaise: -30000,
          replayed: false,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    const onRecorded = vi.fn();

    render(
      <RecordPaymentSheet
        isOpen
        customerId="cust-1"
        customerName="Rahim Hotel"
        currentBalancePaise={120000}
        onClose={vi.fn()}
        onRecorded={onRecorded}
      />,
    );

    const input = screen.getByLabelText("Payment amount in rupees");
    await user.clear(input);
    await user.type(input, "1500");

    expect(
      screen.getByText(/₹300 more than the due balance/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/confirm the advance warning/i),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Record ₹300 as advance/i));
    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("accepts payments above ₹1,00,000 up to ₹10,00,000", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          entry: {
            id: "entry-3",
            amountPaise: 15_000_000,
            paymentMode: "cash",
            note: "",
            createdAt: "2026-12-20T10:00:00Z",
          },
          customerBalancePaise: 0,
          replayed: false,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    const onRecorded = vi.fn();

    render(
      <RecordPaymentSheet
        isOpen
        customerId="cust-1"
        customerName="Mega Caterer"
        currentBalancePaise={15_000_000}
        onClose={vi.fn()}
        onRecorded={onRecorded}
      />,
    );

    expect(screen.getByLabelText("Payment amount in rupees")).toHaveValue(
      "150000",
    );
    await user.click(screen.getByRole("button", { name: "Save payment" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("pins customer due subtitle and payment amount inside compact header and uses compact 64px keypad", () => {
    render(
      <RecordPaymentSheet
        isOpen
        customerId="cust-1"
        customerName="Rahim Hotel"
        currentBalancePaise={158950}
        onClose={vi.fn()}
        onRecorded={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Record payment" });
    expect(dialog).toHaveTextContent("Rahim Hotel • Due ₹1,589.50");

    const keypad = screen.getByRole("group", { name: "Payment keypad" });
    expect(keypad.className).toContain("gap-xs");
    expect(screen.getByRole("button", { name: "1" }).className).toContain(
      "min-h-[64px]",
    );

    // Amount input sits in the pinned header area (before scrollable middle)
    const amountInput = screen.getByLabelText("Payment amount in rupees");
    expect(
      Boolean(
        amountInput.compareDocumentPosition(keypad) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(amountInput.closest('[data-pinned-top="true"]')).not.toBeNull();

    // Optional note sits after keypad in DOM and layout (no order-last focus mismatch)
    const noteInput = screen.getByLabelText("Optional payment note");
    expect(
      Boolean(
        keypad.compareDocumentPosition(noteInput) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    // Polite live readout reflects amount updates
    expect(screen.getByTestId("payment-amount-live")).toHaveTextContent(
      "Payment amount ₹1,589.50",
    );
  });

  it("links invalid amount errors via aria-invalid and aria-describedby on amount input", async () => {
    const user = userEvent.setup();
    render(
      <RecordPaymentSheet
        isOpen
        customerId="cust-1"
        customerName="Rahim Hotel"
        currentBalancePaise={0}
        onClose={vi.fn()}
        onRecorded={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Save payment" }));

    const amountInput = screen.getByLabelText("Payment amount in rupees");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Enter a payment amount greater than zero.");
    expect(amountInput).toHaveAttribute("aria-invalid", "true");
    expect(amountInput).toHaveAttribute("aria-describedby", alert.id);
  });
});

