import { z } from "zod";
import {
  buildQuickAmountsSchema,
  buildQuickCountsSchema,
  buildQuickWeightsSchema,
} from "@/lib/catalog/validation";

export const STORE_DEFAULT_QUICK_WEIGHTS_G = [100, 200, 250, 500, 1000, 2000] as const;
export const STORE_DEFAULT_QUICK_AMOUNTS_PAISE = [10000, 20000, 50000] as const;
export const STORE_DEFAULT_QUICK_COUNTS = [1, 6, 12, 30] as const;
import { normalizeIndianPhone } from "@/lib/auth/phone";

export const STORE_TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Singapore",
  "UTC",
] as const;

export const updateStoreSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter store name.")
      .max(100, "Store name is too long."),
    address: z.string().trim().max(240, "Address is too long.").default(""),
    phone: z
      .string()
      .trim()
      .max(24, "Phone number is too long.")
      .default("")
      .refine(
        (value) => value === "" || isValidStorePhone(value),
        "Enter a valid phone number (10 to 15 digits).",
      ),
    billFooter: z
      .string()
      .trim()
      .max(160, "Bill footer text is too long.")
      .default(""),
    timezone: z
      .enum(STORE_TIMEZONES, {
        message: "Choose a valid store timezone.",
      })
      .default("Asia/Kolkata"),
    defaultPricingBasis: z
      .enum(["final_weight", "live_weight"])
      .default("final_weight"),
    orderWarnMinutes: z
      .number()
      .int("Amber threshold must be whole minutes.")
      .min(1, "Amber threshold must be at least 1 minute.")
      .max(120, "Amber threshold cannot exceed 120 minutes.")
      .default(10),
    orderUrgentMinutes: z
      .number()
      .int("Red threshold must be whole minutes.")
      .min(2, "Red threshold must be at least 2 minutes.")
      .max(240, "Red threshold cannot exceed 240 minutes.")
      .default(20),
    quickWeightsG: buildQuickWeightsSchema(false).optional(),
    quickAmountsPaise: buildQuickAmountsSchema(false).optional(),
    quickCounts: buildQuickCountsSchema(false).optional(),
  })
  .refine((data) => data.orderUrgentMinutes > data.orderWarnMinutes, {
    message: "Red urgent time must be greater than amber warning time.",
    path: ["orderUrgentMinutes"],
  });

export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;

const ALLOWED_PHONE_CHARS = /^[0-9+\s()-]+$/;

export function isValidStorePhone(input: string): boolean {
  const trimmed = input.trim();
  if (!ALLOWED_PHONE_CHARS.test(trimmed)) return false;
  if (normalizeIndianPhone(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function normalizeStorePhone(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  // Strip +91 / 91 country code for 12-digit mobile numbers; preserve leading 0 on STD landlines
  if (digits.length === 12 && digits.startsWith("91")) {
    const mobile = normalizeIndianPhone(trimmed);
    if (mobile) return mobile;
  }
  return digits;
}
