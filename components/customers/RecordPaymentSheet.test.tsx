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

    expect(screen.getByLabelText("Payment amount")).toHaveValue("1200");

    await user.click(screen.getByRole("button", { name: "Half (₹600)" }));
    expect(screen.getByLabelText("Payment amount")).toHaveValue("600");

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

    const input = screen.getByLabelText("Payment amount");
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
});

