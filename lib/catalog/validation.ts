import { z } from "zod";

export const productUnitSchema = z.enum(["kg", "piece", "pack"]);

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, "Enter category name.")
  .max(60, "Category name is too long.");

export const createCategorySchema = z.object({
  name: categoryNameSchema,
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = z.object({
  name: categoryNameSchema.optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const reorderCategoriesSchema = z.object({
  orderedIds: z.array(z.uuid()).min(1).max(200),
});

export const variantNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40, "Variant label is too long.");

export const productNameSchema = z
  .string()
  .trim()
  .min(1, "Enter product name.")
  .max(100, "Product name is too long.");

export const pricingBasisOverrideSchema = z
  .enum(["final_weight", "live_weight"])
  .nullable()
  .optional();

export const createProductSchema = z.object({
  name: productNameSchema,
  categoryId: z.uuid("Choose a category."),
  unit: productUnitSchema,
  pricePaise: z
    .number()
    .int("Price must be a whole paise integer.")
    .min(0, "Price cannot be negative.")
    .max(10_000_000, "Price is too high."),
  variants: z.array(variantNameSchema).max(20).default([]),
  imagePath: z.string().trim().max(240).nullable().optional(),
  pricingBasis: pricingBasisOverrideSchema.default(null),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = z.object({
  name: productNameSchema.optional(),
  categoryId: z.uuid("Choose a category.").optional(),
  unit: productUnitSchema.optional(),
  pricePaise: z
    .number()
    .int("Price must be a whole paise integer.")
    .min(0, "Price cannot be negative.")
    .max(10_000_000, "Price is too high.")
    .optional(),
  variants: z.array(variantNameSchema).max(20).optional(),
  imagePath: z.string().trim().max(240).nullable().optional(),
  pricingBasis: pricingBasisOverrideSchema,
  isActive: z.boolean().optional(),
});

/**
 * Parses a rupee input string like "220", "220.50", or ".5" into exact integer paise.
 * Returns null if invalid, negative, or above maxPaise.
 */
export function parseRupeesToPaise(
  input: string,
  maxPaise = 10_000_000,
): number | null {
  let trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(".")) {
    trimmed = `0${trimmed}`;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;

  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (!wholePart) return null;
  const wholeRupees = Number.parseInt(wholePart, 10);
  const paiseFraction = Number.parseInt(fracPart.padEnd(2, "0"), 10);
  const total = wholeRupees * 100 + paiseFraction;
  if (!Number.isSafeInteger(total) || total < 0 || total > maxPaise) {
    return null;
  }
  return total;
}

/**
 * Formats integer paise to a clean editable rupee string ("220" or "220.50").
 */
export function paiseToRupeeInput(paise: number): string {
  const safe = Math.max(0, Math.trunc(paise));
  const whole = Math.trunc(safe / 100);
  const rem = safe % 100;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, "0")}`;
}

export function normalizeVariants(variants: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of variants) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

