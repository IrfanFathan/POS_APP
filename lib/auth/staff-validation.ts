import { z } from "zod";
import { phoneInputSchema, pinSchema } from "@/lib/auth/phone";
import type { StaffRole } from "@/lib/auth/permissions";

export type ManageableStaffRole = "manager" | "cashier";

export type StaffPermissionFlags = {
  canEditPrice: boolean;
  canVoid: boolean;
  canDiscount: boolean;
  canViewReports: boolean;
  canCreateOrder: boolean;
  canMarkReady: boolean;
  canEditOrderWeight: boolean;
  canCancelOrder: boolean;
};

export const manageableRoleSchema = z.enum(["manager", "cashier"]);

export const permissionFlagsSchema = z.object({
  canEditPrice: z.boolean().default(false),
  canVoid: z.boolean().default(false),
  canDiscount: z.boolean().default(false),
  canViewReports: z.boolean().default(false),
  canCreateOrder: z.boolean().default(true),
  canMarkReady: z.boolean().default(false),
  canEditOrderWeight: z.boolean().default(true),
  canCancelOrder: z.boolean().default(false),
});

export const inviteStaffSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter staff name.")
    .max(80, "Staff name is too long."),
  phone: phoneInputSchema,
  role: manageableRoleSchema,
  pin: pinSchema,
  canEditPrice: z.boolean().default(false),
  canVoid: z.boolean().default(false),
  canDiscount: z.boolean().default(false),
  canViewReports: z.boolean().default(false),
  canCreateOrder: z.boolean().default(true),
  canMarkReady: z.boolean().default(false),
  canEditOrderWeight: z.boolean().default(true),
  canCancelOrder: z.boolean().default(false),
});

export const updateStaffSchema = z.object({
  role: manageableRoleSchema,
  canEditPrice: z.boolean(),
  canVoid: z.boolean(),
  canDiscount: z.boolean(),
  canViewReports: z.boolean(),
  canCreateOrder: z.boolean().default(true),
  canMarkReady: z.boolean().default(false),
  canEditOrderWeight: z.boolean().default(true),
  canCancelOrder: z.boolean().default(false),
});

export const resetStaffPinSchema = z.object({
  pin: pinSchema,
});

export const changePinSchema = z
  .object({
    currentPin: pinSchema,
    newPin: pinSchema,
  })
  .refine((data) => data.currentPin !== data.newPin, {
    message: "Choose a different PIN from your current PIN.",
    path: ["newPin"],
  });

export function getDefaultPermissionsForRole(
  role: ManageableStaffRole,
): StaffPermissionFlags {
  if (role === "manager") {
    return {
      canEditPrice: true,
      canVoid: false,
      canDiscount: true,
      canViewReports: true,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: true,
    };
  }
  return {
    canEditPrice: false,
    canVoid: false,
    canDiscount: false,
    canViewReports: false,
    canCreateOrder: true,
    canMarkReady: false,
    canEditOrderWeight: true,
    canCancelOrder: false,
  };
}

export function normalizeStaffPermissionsForRole(
  role: StaffRole,
  flags: StaffPermissionFlags,
): StaffPermissionFlags {
  if (role === "owner") {
    return {
      canEditPrice: true,
      canVoid: true,
      canDiscount: true,
      canViewReports: true,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: true,
    };
  }
  if (role === "cashier") {
    return {
      canEditPrice: false,
      canVoid: false,
      canDiscount: Boolean(flags.canDiscount),
      canViewReports: false,
      canCreateOrder: Boolean(flags.canCreateOrder),
      canMarkReady: Boolean(flags.canMarkReady),
      canEditOrderWeight: Boolean(flags.canEditOrderWeight),
      canCancelOrder: Boolean(flags.canCancelOrder),
    };
  }
  return {
    canEditPrice: Boolean(flags.canEditPrice),
    canVoid: Boolean(flags.canVoid),
    canDiscount: Boolean(flags.canDiscount),
    canViewReports: Boolean(flags.canViewReports),
    canCreateOrder: Boolean(flags.canCreateOrder),
    canMarkReady: Boolean(flags.canMarkReady),
    canEditOrderWeight: Boolean(flags.canEditOrderWeight),
    canCancelOrder: Boolean(flags.canCancelOrder),
  };
}

export function generateTemporaryPin(): string {
  const range = 9000;
  const maxValid = Math.floor(0x1_0000_0000 / range) * range;
  const buffer = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buffer);
    const value = buffer[0];
    if (value !== undefined && value < maxValid) {
      return String(1000 + (value % range));
    }
  }
}

function getGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

const NON_LATIN_CHAR_PATTERN = /[\u0D00-\u0D7F]|[^\u0000-\u024F]/;

export function getStaffInitials(name: string): string {
  const [first, second] = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);

  if (!first) return "ST";
  const firstGraphemes = getGraphemes(first);
  const firstChar = firstGraphemes[0] ?? "";

  if (!second) {
    if (NON_LATIN_CHAR_PATTERN.test(first)) {
      return firstChar.toUpperCase();
    }
    return firstGraphemes.slice(0, 2).join("").toUpperCase();
  }

  if (
    NON_LATIN_CHAR_PATTERN.test(first) ||
    NON_LATIN_CHAR_PATTERN.test(second)
  ) {
    return firstChar.toUpperCase();
  }

  const secondGraphemes = getGraphemes(second);
  return `${firstChar}${secondGraphemes[0] ?? ""}`.toUpperCase();
}
