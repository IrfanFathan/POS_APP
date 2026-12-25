import { redirect } from "next/navigation";
import {
  canAccessRoute,
  type ActiveStaff,
  type AppRouteKey,
} from "@/lib/auth/permissions";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type StaffQueryRow = {
  id: string;
  store_id: string;
  user_id: string;
  name: string;
  phone: string;
  role: "owner" | "manager" | "cashier";
  can_edit_price: boolean;
  can_void: boolean;
  can_discount: boolean;
  can_view_reports: boolean;
  can_create_order: boolean;
  can_mark_ready: boolean;
  can_edit_order_weight: boolean;
  can_cancel_order: boolean;
  is_active: boolean;
  stores: { name: string } | Array<{ name: string }> | null;
};

export async function getActiveStaffContext(): Promise<ActiveStaff | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data, error } = await supabase
    .from("staff")
    .select(
      "id, store_id, user_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active, stores(name)",
    )
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const row = data as StaffQueryRow;
  const storeObj = Array.isArray(row.stores) ? row.stores[0] : row.stores;

  return {
    id: row.id,
    storeId: row.store_id,
    storeName: storeObj?.name ?? "Chicken Shop POS",
    userId: row.user_id,
    name: row.name,
    phone: row.phone,
    role: row.role,
    canEditPrice: row.can_edit_price,
    canVoid: row.can_void,
    canDiscount: row.can_discount,
    canViewReports: row.can_view_reports,
    canCreateOrder: row.can_create_order,
    canMarkReady: row.can_mark_ready,
    canEditOrderWeight: row.can_edit_order_weight,
    canCancelOrder: row.can_cancel_order,
    isActive: row.is_active,
  };
}

export async function requireActiveStaff(): Promise<ActiveStaff> {
  const staff = await getActiveStaffContext();
  if (!staff) {
    redirect("/login");
  }
  return staff;
}

export async function checkRouteAccess(route: AppRouteKey): Promise<{
  staff: ActiveStaff;
  authorized: boolean;
}> {
  const staff = await requireActiveStaff();
  return {
    staff,
    authorized: canAccessRoute(staff, route),
  };
}

