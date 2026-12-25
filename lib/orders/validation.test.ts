import { describe, expect, it } from "vitest";
import { formatTokenNumber } from "@/lib/format";
import {
  buildWhatsAppOrderReadyUrl,
  classifyWaitMinutes,
  computeOrderItemLineTotalPaise,
  getBillableOrderItemQuantity,
} from "./validation";

describe("orders validation & helpers", () => {
  it("formats token numbers cleanly as T-1, T-12", () => {
    expect(formatTokenNumber(1)).toBe("T-1");
    expect(formatTokenNumber(42)).toBe("T-42");
    expect(() => formatTokenNumber(0)).toThrow(RangeError);
  });

  it("computes billable quantity and line total for final_weight vs live_weight", () => {
    // final_weight uses finalQuantity when entered, plannedQuantity otherwise
    expect(
      getBillableOrderItemQuantity({
        pricingBasis: "final_weight",
        plannedQuantity: 1000,
        finalQuantity: null,
      }),
    ).toBe(1000);
    expect(
      getBillableOrderItemQuantity({
        pricingBasis: "final_weight",
        plannedQuantity: 1000,
        finalQuantity: 1250,
      }),
    ).toBe(1250);
    expect(
      computeOrderItemLineTotalPaise({
        unit: "kg",
        unitPricePaise: 22000,
        pricingBasis: "final_weight",
        plannedQuantity: 1000,
        finalQuantity: 1250,
      }),
    ).toBe(27500);

    // live_weight always bills plannedQuantity (live bird weight) even after dressed weight entered
    expect(
      getBillableOrderItemQuantity({
        pricingBasis: "live_weight",
        plannedQuantity: 1500,
        finalQuantity: 1050,
      }),
    ).toBe(1500);
    expect(
      computeOrderItemLineTotalPaise({
        unit: "kg",
        unitPricePaise: 15000,
        pricingBasis: "live_weight",
        plannedQuantity: 1500,
        finalQuantity: 1050,
      }),
    ).toBe(22500);
  });

  it("classifies waiting time into normal, slow (amber), and urgent (red)", () => {
    const base = Date.parse("2026-12-25T10:00:00Z");
    expect(
      classifyWaitMinutes({
        createdAtIso: "2026-12-25T09:55:00Z",
        nowMs: base,
        warnMinutes: 10,
        urgentMinutes: 20,
      }),
    ).toEqual({
      minutes: 5,
      severity: "normal",
      shortLabel: "5m",
      ariaLabel: "Waiting 5 minutes",
    });

    expect(
      classifyWaitMinutes({
        createdAtIso: "2026-12-25T09:46:00Z",
        nowMs: base,
        warnMinutes: 10,
        urgentMinutes: 20,
      }),
    ).toEqual({
      minutes: 14,
      severity: "slow",
      shortLabel: "14m • Slow",
      ariaLabel: "Waiting 14 minutes, Slow",
    });

    expect(
      classifyWaitMinutes({
        createdAtIso: "2026-12-25T09:35:00Z",
        nowMs: base,
        warnMinutes: 10,
        urgentMinutes: 20,
      }),
    ).toEqual({
      minutes: 25,
      severity: "urgent",
      shortLabel: "25m • Urgent",
      ariaLabel: "Waiting 25 minutes, Urgent",
    });
  });

  it("builds WhatsApp Order Ready URL and returns null without valid phone", () => {
    expect(
      buildWhatsAppOrderReadyUrl({
        phone: null,
        storeName: "Malabar Poultry",
        tokenNo: 12,
        customerName: "Walk-in",
        totalPaise: 48000,
      }),
    ).toBeNull();

    const url = buildWhatsAppOrderReadyUrl({
      phone: "9847111001",
      storeName: "Malabar Poultry",
      tokenNo: 12,
      customerName: "Rahim Hotel",
      totalPaise: 48000,
      readyTemplate:
        "Hi {customer}, {token} from {store} is ready. Bill {total}.",
    });
    expect(url).toContain("https://wa.me/919847111001?text=");
    expect(decodeURIComponent(url!)).toContain(
      "Hi Rahim Hotel, T-12 from Malabar Poultry is ready. Bill ₹480.",
    );
  });
});

