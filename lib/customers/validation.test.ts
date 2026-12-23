import { describe, expect, it } from "vitest";
import {
  buildDefaultReminderMessage,
  buildWhatsAppReminderUrl,
  formatDisplayPhone,
  getIstDateGroupLabel,
  recomputeBalanceFromLedger,
  recordPaymentSchema,
  updateCustomerSchema,
} from "./validation";

describe("customers validation and helpers", () => {
  it("validates customer updates with optional Indian phone", () => {
    expect(
      updateCustomerSchema.safeParse({
        name: "Rahim Hotel",
        phone: "+91 98470 12345",
        notes: "Morning delivery",
      }).success,
    ).toBe(true);

    expect(
      updateCustomerSchema.safeParse({
        name: "Walk-in Regular",
        phone: "",
        notes: "",
      }).success,
    ).toBe(true);

    expect(
      updateCustomerSchema.safeParse({
        name: "Bad Phone",
        phone: "12345",
      }).success,
    ).toBe(false);
  });

  it("validates payment recording payloads", () => {
    expect(
      recordPaymentSchema.safeParse({
        amountPaise: 50000,
        paymentMode: "upi",
        note: "GPay ref 1234",
      }).success,
    ).toBe(true);

    expect(
      recordPaymentSchema.safeParse({
        amountPaise: 0,
        paymentMode: "cash",
      }).success,
    ).toBe(false);

    expect(
      recordPaymentSchema.safeParse({
        amountPaise: 1000,
        paymentMode: "credit",
      }).success,
    ).toBe(false);
  });

  it("recomputes customer balance from debits, payments, and reversals", () => {
    expect(
      recomputeBalanceFromLedger([
        { entryType: "debit", amountPaise: 125000 },
        { entryType: "payment", amountPaise: 50000 },
        { entryType: "debit", amountPaise: 45000 },
      ]),
    ).toBe(120000);

    expect(
      recomputeBalanceFromLedger([
        { entryType: "debit", amountPaise: 80000 },
        { entryType: "reversal", amountPaise: 80000 },
      ]),
    ).toBe(0);

    expect(
      recomputeBalanceFromLedger([
        { entryType: "debit", amountPaise: 50000 },
        { entryType: "payment", amountPaise: 70000 },
      ]),
    ).toBe(-20000);
  });

  it("builds safe WhatsApp reminder URLs and rejects missing/invalid phone", () => {
    const msg = buildDefaultReminderMessage({
      customerName: "Rahim Hotel",
      storeName: "Malabar Poultry",
      balancePaise: 120000,
    });
    expect(msg).toContain("₹1,200");
    expect(msg).toContain("Malabar Poultry");

    const url = buildWhatsAppReminderUrl("98470 12345", msg);
    expect(url).toMatch(/^https:\/\/wa\.me\/919847012345\?text=/);
    expect(decodeURIComponent(url!.split("?text=")[1]!)).toBe(msg);

    expect(buildWhatsAppReminderUrl(null, msg)).toBeNull();
    expect(buildWhatsAppReminderUrl("123", msg)).toBeNull();
    expect(buildWhatsAppReminderUrl("9847012345", "   ")).toBeNull();
  });

  it("uses custom reminder template and bill footer when balance is due", () => {
    const msg = buildDefaultReminderMessage({
      customerName: "Rahim Hotel",
      storeName: "Malabar Poultry",
      balancePaise: 158950,
      reminderTemplate:
        "നമസ്കാരം {customer}, {store} ബാക്കി {due} ദയവായി അടയ്ക്കുക.",
      billFooter: "Fresh chicken daily!",
    });

    expect(msg).toBe(
      "നമസ്കാരം Rahim Hotel, Malabar Poultry ബാക്കി ₹1,589.50 ദയവായി അടയ്ക്കുക.\n\nFresh chicken daily!",
    );

    const paidUpWithWhitespace = buildDefaultReminderMessage({
      customerName: "Fathima Mess",
      storeName: "Malabar Poultry",
      balancePaise: 0,
      reminderTemplate: "   ",
      billFooter: "Fresh chicken daily!",
    });
    expect(paidUpWithWhitespace).toContain("(paid up)");
    expect(paidUpWithWhitespace).toContain("Fresh chicken daily!");

    // Surrogate-pair safe truncation at MAX_REMINDER_MESSAGE_LENGTH (no lone surrogate crash)
    const longEmojiTemplate = `${"🙏".repeat(699)}X`;
    const clamped = buildDefaultReminderMessage({
      customerName: "Rahim Hotel",
      storeName: "Malabar Poultry",
      balancePaise: 50000,
      reminderTemplate: longEmojiTemplate,
      billFooter: "Footer",
    });
    expect(Array.from(clamped).length).toBe(700);
    expect(() => buildWhatsAppReminderUrl("9847012345", clamped)).not.toThrow();
  });

  it("formats Indian phones and IST date labels", () => {
    expect(formatDisplayPhone("9847012345")).toBe("+91 98470 12345");
    expect(formatDisplayPhone(null)).toBeNull();

    const now = new Date("2026-12-20T10:00:00+05:30");
    expect(getIstDateGroupLabel("2026-12-20T09:00:00+05:30", now).label).toBe(
      "Today",
    );
    expect(getIstDateGroupLabel("2026-12-19T22:00:00+05:30", now).label).toBe(
      "Yesterday",
    );
    expect(getIstDateGroupLabel("2026-12-15T11:00:00+05:30", now).label).toContain(
      "15",
    );
  });
});

