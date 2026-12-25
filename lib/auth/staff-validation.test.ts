import { describe, expect, it } from "vitest";
import {
  generateTemporaryPin,
  getDefaultPermissionsForRole,
  getStaffInitials,
  normalizeStaffPermissionsForRole,
} from "./staff-validation";

describe("staff-validation", () => {
  it("enforces owner locked-on and cashier restrictions when normalizing permissions", () => {
    expect(
      normalizeStaffPermissionsForRole("owner", {
        canEditPrice: false,
        canVoid: false,
        canDiscount: false,
        canViewReports: false,
        canCreateOrder: false,
        canMarkReady: false,
        canEditOrderWeight: false,
        canCancelOrder: false,
      }),
    ).toEqual({
      canEditPrice: true,
      canVoid: true,
      canDiscount: true,
      canViewReports: true,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: true,
    });

    expect(
      normalizeStaffPermissionsForRole("cashier", {
        canEditPrice: true,
        canVoid: true,
        canDiscount: true,
        canViewReports: true,
        canCreateOrder: true,
        canMarkReady: true,
        canEditOrderWeight: true,
        canCancelOrder: false,
      }),
    ).toEqual({
      canEditPrice: false,
      canVoid: false,
      canDiscount: true,
      canViewReports: false,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: false,
    });

    expect(
      normalizeStaffPermissionsForRole("manager", {
        canEditPrice: false,
        canVoid: true,
        canDiscount: false,
        canViewReports: true,
        canCreateOrder: true,
        canMarkReady: true,
        canEditOrderWeight: true,
        canCancelOrder: true,
      }),
    ).toEqual({
      canEditPrice: false,
      canVoid: true,
      canDiscount: false,
      canViewReports: true,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: true,
    });
  });

  it("provides sensible defaults per role", () => {
    expect(getDefaultPermissionsForRole("cashier")).toEqual({
      canEditPrice: false,
      canVoid: false,
      canDiscount: false,
      canViewReports: false,
      canCreateOrder: true,
      canMarkReady: false,
      canEditOrderWeight: true,
      canCancelOrder: false,
    });
    expect(getDefaultPermissionsForRole("manager")).toEqual({
      canEditPrice: true,
      canVoid: false,
      canDiscount: true,
      canViewReports: true,
      canCreateOrder: true,
      canMarkReady: true,
      canEditOrderWeight: true,
      canCancelOrder: true,
    });
  });

  it("generates 4-digit pins and clean initials", () => {
    for (let i = 0; i < 10; i += 1) {
      expect(generateTemporaryPin()).toMatch(/^[1-9][0-9]{3}$/);
    }
    expect(getStaffInitials("Rasheed K")).toBe("RK");
    expect(getStaffInitials("Arun")).toBe("AR");
    expect(getStaffInitials("   ")).toBe("ST");
    expect(getStaffInitials("രാജേഷ് ഹോട്ടൽ")).toBe("രാ");
    expect(getStaffInitials("ബ്രോയിലർ")).toBe("ബ്രോ");
    expect(getStaffInitials("അമീൻ Owner")).toBe("അ");
    expect(getStaffInitials("Hotel രാജേഷ്")).toBe("H");
  });
});

