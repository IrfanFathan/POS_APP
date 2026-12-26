import { describe, expect, it } from "vitest";
import {
  buildSalesCsv,
  buildSalesTrendBuckets,
  escapeCsvCell,
  renderTemplatePreview,
  resolveIstDateRange,
  voidSaleSchema,
  whatsappSettingsSchema,
} from "./validation";

describe("reports validation and helpers", () => {
  it("validates void reason and WhatsApp settings schemas", () => {
    expect(voidSaleSchema.safeParse({ reason: "" }).success).toBe(false);
    expect(voidSaleSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(
      voidSaleSchema.safeParse({ reason: "Wrong weight" }).success,
    ).toBe(true);

    expect(
      whatsappSettingsSchema.safeParse({
        billFooter: "Thank you!",
        whatsappTemplate: "Hi {customer}, total {total}",
        whatsappReminderTemplate: "Hi {customer}, due {due}",
        whatsappAskBeforeSend: true,
      }).success,
    ).toBe(true);
  });

  it("renders WhatsApp template placeholders safely", () => {
    expect(
      renderTemplatePreview("Hi {customer} at {store}: {total}, due {due}", {
        customer: "Rahim Hotel",
        store: "Malabar Poultry",
        total: "₹850",
        due: "₹450",
      }),
    ).toBe("Hi Rahim Hotel at Malabar Poultry: ₹850, due ₹450");
  });

  it("resolves IST date ranges properly", () => {
    const now = new Date("2026-12-20T10:00:00+05:30");
    const today = resolveIstDateRange({ range: "today", now });
    expect(today.startDate).toBe("2026-12-20");
    expect(today.endDate).toBe("2026-12-20");

    const week = resolveIstDateRange({ range: "7d", now });
    expect(week.startDate).toBe("2026-12-14");
    expect(week.endDate).toBe("2026-12-20");

    const custom = resolveIstDateRange({
      range: "custom",
      start: "2026-12-10",
      end: "2026-12-15",
      now,
    });
    expect(custom.startDate).toBe("2026-12-10");
    expect(custom.endDate).toBe("2026-12-15");

    const rolled = resolveIstDateRange({
      range: "custom",
      start: "2026-02-31",
      end: "2026-03-05",
      now,
    });
    expect(rolled.range).toBe("today");
    expect(rolled.label).toBe("Today");

    const clamped = resolveIstDateRange({
      range: "custom",
      start: "2025-01-01",
      end: "2027-01-01",
      now,
    });
    expect(clamped.endDate).toBe("2026-01-01");
    expect(clamped.label).toBe("2025-01-01 to 2026-01-01");

    expect(whatsappSettingsSchema.safeParse({}).success).toBe(false);
  });

  it("neutralizes CSV formula injection and outputs UTF-8 BOM", () => {
    expect(escapeCsvCell("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
    expect(escapeCsvCell(" =1+1")).toBe("' =1+1");
    expect(escapeCsvCell("+919847012345")).toBe("'+919847012345");
    expect(escapeCsvCell('Hotel "A", Kochi')).toBe('"Hotel ""A"", Kochi"');

    const csv = buildSalesCsv([
      {
        billNumber: "B-000123",
        createdAt: "2026-12-20T05:00:00Z",
        staffName: "=Arun",
        customerName: "Rahim Hotel",
        paymentMode: "credit",
        subtotalPaise: 85000,
        discountPaise: 0,
        totalPaise: 85000,
        paidPaise: 40000,
        duePaise: 45000,
        voided: false,
        voidReason: "",
      },
    ]);
    expect(csv.startsWith("\uFEFFBill #,")).toBe(true);
    expect(csv).toContain("'=Arun");
    expect(csv).toContain("CREDIT");
    expect(csv).toContain("₹850");
  });

  it("aggregates real sales rows into IST time slots and daily buckets", () => {
    const todayBuckets = buildSalesTrendBuckets({
      rows: [
        { createdAt: "2026-12-20T05:00:00Z", totalPaise: 50000 }, // 10:30 AM IST -> 9-12p
        { createdAt: "2026-12-20T13:30:00Z", totalPaise: 70000 }, // 7:00 PM IST -> 6-9p
      ],
      range: "today",
      startDate: "2026-12-20",
      endDate: "2026-12-20",
    });
    expect(todayBuckets).toHaveLength(6);
    expect(todayBuckets.find((b) => b.key === "morning")?.totalPaise).toBe(50000);
    expect(todayBuckets.find((b) => b.key === "evening")?.totalPaise).toBe(70000);

    const weekBuckets = buildSalesTrendBuckets({
      rows: [
        { createdAt: "2026-12-19T06:00:00Z", totalPaise: 120000 },
        { createdAt: "2026-12-20T06:00:00Z", totalPaise: 240000 },
      ],
      range: "7d",
      startDate: "2026-12-14",
      endDate: "2026-12-20",
    });
    expect(weekBuckets).toHaveLength(7);
    expect(weekBuckets[5]?.totalPaise).toBe(120000);
    expect(weekBuckets[6]?.totalPaise).toBe(240000);
  });
});

