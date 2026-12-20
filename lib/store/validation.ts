import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/auth/phone";

export const updateStoreSchema = z.object({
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
