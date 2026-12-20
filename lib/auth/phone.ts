import { z } from "zod";

export const pinSchema = z
  .string()
  .regex(/^[0-9]{4}$/, "Enter a 4-digit PIN.");

export const phoneInputSchema = z.string().trim().min(1).max(24);

export function normalizeIndianPhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 24 || !/^[0-9+\s-]+$/.test(trimmed)) {
    return null;
  }

  let digits = trimmed.replace(/\D/g, "");

  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (!/^[0-9]{10}$/.test(digits)) {
    return null;
  }

  return digits;
}
