import { describe, expect, test } from "vitest";
import {
  canAccessRoute,
  getBottomNavItems,
  hasPermission,
  type ActiveStaff,
} from "./permissions";

function makeStaff(overrides: Partial<ActiveStaff> = {}): ActiveStaff {
  return {
    id: "staff-1",
    storeId: "store-1",
    storeName: "Malabar Poultry",
    userId: "user-1",
    name: "Arun",
    phone: "9847000003",
    role: "cashier",
    canEditPrice: false,
    canVoid: false,
    canDiscount: false,
    canViewReports: false,
    canCreateOrder: true,
    canMarkReady: false,
    canEditOrderWeight: true,
    canCancelOrder: false,
    isActive: true,
    ...overrides,
  };
}

describe("hasPermission", () => {
  test("grants all permissions to active owner", () => {
    const owner = makeStaff({ role: "owner" });
    expect(hasPermission(owner, "edit_price")).toBe(true);
    expect(hasPermission(owner, "void")).toBe(true);
    expect(hasPermission(owner, "discount")).toBe(true);
    expect(hasPermission(owner, "view_reports")).toBe(true);
  });

  test("never grants edit_price or void to cashier even if flags are set", () => {
    const cashier = makeStaff({
      role: "cashier",
      canEditPrice: true,
      canVoid: true,
      canDiscount: true,
      canViewReports: true,
    });
    expect(hasPermission(cashier, "edit_price")).toBe(false);
    expect(hasPermission(cashier, "void")).toBe(false);
    expect(hasPermission(cashier, "discount")).toBe(true);
    expect(hasPermission(cashier, "view_reports")).toBe(false);
  });

  test("denies all permissions when staff is inactive", () => {
    const inactiveOwner = makeStaff({ role: "owner", isActive: false });
    expect(hasPermission(inactiveOwner, "edit_price")).toBe(false);
    expect(hasPermission(inactiveOwner, "void")).toBe(false);
  });
});

describe("getBottomNavItems", () => {
  test("shows Sell and Customers only for cashier", () => {
    const items = getBottomNavItems(makeStaff({ role: "cashier" }));
    expect(items.map((i) => i.key)).toEqual(["sell", "customers"]);
  });

  test("adds Products, Reports, and More for manager and owner", () => {
    const managerItems = getBottomNavItems(
      makeStaff({ role: "manager", canViewReports: true }),
    );
    expect(managerItems.map((i) => i.key)).toEqual([
      "sell",
      "customers",
      "products",
      "reports",
      "more",
    ]);

    const ownerItems = getBottomNavItems(makeStaff({ role: "owner" }));
    expect(ownerItems.map((i) => i.key)).toEqual([
      "sell",
      "customers",
      "products",
      "reports",
      "more",
    ]);
  });

  test("hides Reports tab for manager without view_reports permission", () => {
    const managerItems = getBottomNavItems(
      makeStaff({ role: "manager", canViewReports: false }),
    );
    expect(managerItems.map((i) => i.key)).toEqual([
      "sell",
      "customers",
      "products",
      "more",
    ]);
  });
});

describe("canAccessRoute", () => {
  test("enforces role and permission boundaries on routes", () => {
    const cashier = makeStaff({ role: "cashier" });
    expect(canAccessRoute(cashier, "sell")).toBe(true);
    expect(canAccessRoute(cashier, "customers")).toBe(true);
    expect(canAccessRoute(cashier, "profile")).toBe(true);
    expect(canAccessRoute(cashier, "products")).toBe(false);
    expect(canAccessRoute(cashier, "reports")).toBe(false);
    expect(canAccessRoute(cashier, "staff")).toBe(false);
    expect(canAccessRoute(cashier, "store")).toBe(false);

    const manager = makeStaff({ role: "manager", canViewReports: true });
    expect(canAccessRoute(manager, "products")).toBe(true);
    expect(canAccessRoute(manager, "reports")).toBe(true);
    expect(canAccessRoute(manager, "staff")).toBe(false);
    expect(canAccessRoute(manager, "store")).toBe(false);

    const owner = makeStaff({ role: "owner" });
    expect(canAccessRoute(owner, "staff")).toBe(true);
    expect(canAccessRoute(owner, "store")).toBe(true);
  });
});

