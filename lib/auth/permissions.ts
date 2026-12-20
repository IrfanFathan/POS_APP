export type StaffRole = "owner" | "manager" | "cashier";

export type StaffPermission =
  | "edit_price"
  | "void"
  | "discount"
  | "view_reports";

export type ActiveStaff = {
  id: string;
  storeId: string;
  storeName: string;
  userId: string;
  name: string;
  phone: string;
  role: StaffRole;
  canEditPrice: boolean;
  canVoid: boolean;
  canDiscount: boolean;
  canViewReports: boolean;
  isActive: boolean;
};

export type AppRouteKey =
  | "sell"
  | "customers"
  | "products"
  | "reports"
  | "more"
  | "staff"
  | "store"
  | "profile";

export type BottomNavItem = {
  key: "sell" | "customers" | "products" | "reports" | "more";
  label: string;
  href: string;
};

export function hasPermission(
  staff: Pick<
    ActiveStaff,
    | "role"
    | "isActive"
    | "canEditPrice"
    | "canVoid"
    | "canDiscount"
    | "canViewReports"
  >,
  permission: StaffPermission,
): boolean {
  if (!staff.isActive) return false;
  if (staff.role === "owner") return true;

  switch (permission) {
    case "edit_price":
      return staff.role === "manager" && staff.canEditPrice;
    case "void":
      return staff.role === "manager" && staff.canVoid;
    case "discount":
      return staff.canDiscount;
    case "view_reports":
      return staff.role === "manager" && staff.canViewReports;
  }
}

export function canAccessRoute(
  staff: ActiveStaff,
  route: AppRouteKey,
): boolean {
  if (!staff.isActive) return false;

  switch (route) {
    case "sell":
    case "customers":
    case "profile":
      return true;
    case "products":
    case "more":
      return staff.role === "owner" || staff.role === "manager";
    case "reports":
      return (
        staff.role === "owner" ||
        (staff.role === "manager" && hasPermission(staff, "view_reports"))
      );
    case "staff":
    case "store":
      return staff.role === "owner";
  }
}

export function getBottomNavItems(staff: ActiveStaff): BottomNavItem[] {
  if (!staff.isActive) return [];

  const items: BottomNavItem[] = [
    { key: "sell", label: "Sell", href: "/sell" },
    { key: "customers", label: "Customers", href: "/customers" },
  ];

  if (staff.role === "cashier") {
    return items;
  }

  items.push({ key: "products", label: "Products", href: "/products" });

  if (canAccessRoute(staff, "reports")) {
    items.push({ key: "reports", label: "Reports", href: "/reports" });
  }

  items.push({ key: "more", label: "More", href: "/more" });

  return items;
}

