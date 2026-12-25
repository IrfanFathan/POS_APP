import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { StaffRole } from "@/lib/auth/permissions";

export type StaffMemberSummary = {
  id: string;
  storeId: string;
  name: string;
  phone: string;
  role: StaffRole;
  canEditPrice: boolean;
  canVoid: boolean;
  canDiscount: boolean;
  canViewReports: boolean;
  canCreateOrder: boolean;
  canMarkReady: boolean;
  canEditOrderWeight: boolean;
  canCancelOrder: boolean;
  isActive: boolean;
  todaySalesPaise: number;
};

export type StaffRecentSale = {
  id: string;
  paymentMode: "cash" | "upi" | "credit" | "split";
  totalPaise: number;
  createdAt: string;
  customerName: string;
};

export type StaffMemberDetail = StaffMemberSummary & {
  last7DaysSalesPaise: number;
  recentSales: StaffRecentSale[];
};

type StaffDbRow = {
  id: string;
  store_id: string;
  name: string;
  phone: string;
  role: StaffRole;
  can_edit_price: boolean;
  can_void: boolean;
  can_discount: boolean;
  can_view_reports: boolean;
  can_create_order: boolean;
  can_mark_ready: boolean;
  can_edit_order_weight: boolean;
  can_cancel_order: boolean;
  is_active: boolean;
};

type SaleTotalDbRow = {
  staff_id: string;
  total_paise: number;
};

type RecentSaleDbRow = {
  id: string;
  payment_mode: "cash" | "upi" | "credit" | "split";
  total_paise: number;
  created_at: string;
  customers: { name: string } | Array<{ name: string }> | null;
};

const ROLE_ORDER: Record<StaffRole, number> = {
  owner: 0,
  manager: 1,
  cashier: 2,
};

export function getIstDayStartIso(daysAgo = 0): string {
  const target = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const istDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(target);
  return `${istDate}T00:00:00+05:30`;
}

function mapStaffRow(
  row: StaffDbRow,
  todaySalesPaise: number,
): StaffMemberSummary {
  return {
    id: row.id,
    storeId: row.store_id,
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
    todaySalesPaise,
  };
}

export async function getStoreStaffList(storeId: string): Promise<{
  members: StaffMemberSummary[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const todayIso = getIstDayStartIso(0);

  const [staffResult, salesResult] = await Promise.all([
    supabase
      .from("staff")
      .select(
        "id, store_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active",
      )
      .eq("store_id", storeId),
    supabase
      .from("sales")
      .select("staff_id, total_paise")
      .eq("store_id", storeId)
      .is("voided_at", null)
      .gte("created_at", todayIso),
  ]);

  if (staffResult.error || salesResult.error) {
    return {
      members: [],
      error: "Could not load staff list. Try again.",
    };
  }

  const totalsByStaff = new Map<string, number>();
  for (const row of (salesResult.data ?? []) as SaleTotalDbRow[]) {
    totalsByStaff.set(
      row.staff_id,
      (totalsByStaff.get(row.staff_id) ?? 0) + row.total_paise,
    );
  }

  const members = ((staffResult.data ?? []) as StaffDbRow[])
    .map((row) => mapStaffRow(row, totalsByStaff.get(row.id) ?? 0))
    .sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      const roleDiff = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
      if (roleDiff !== 0) return roleDiff;
      return a.name.localeCompare(b.name);
    });

  return { members, error: null };
}

export async function getStoreStaffDetail(
  storeId: string,
  staffId: string,
): Promise<{
  member: StaffMemberDetail | null;
  notFound: boolean;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();
  const todayIso = getIstDayStartIso(0);
  const sevenDaysIso = getIstDayStartIso(6);

  const [staffResult, salesResult] = await Promise.all([
    supabase
      .from("staff")
      .select(
        "id, store_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active",
      )
      .eq("store_id", storeId)
      .eq("id", staffId)
      .maybeSingle(),
    supabase
      .from("sales")
      .select("id, payment_mode, total_paise, created_at, customers(name)")
      .eq("store_id", storeId)
      .eq("staff_id", staffId)
      .is("voided_at", null)
      .gte("created_at", sevenDaysIso)
      .order("created_at", { ascending: false }),
  ]);

  if (staffResult.error) {
    return {
      member: null,
      notFound: false,
      error: "Could not load staff details. Try again.",
    };
  }

  if (!staffResult.data) {
    return {
      member: null,
      notFound: true,
      error: null,
    };
  }

  if (salesResult.error) {
    return {
      member: null,
      notFound: false,
      error: "Could not load staff sales history. Try again.",
    };
  }

  const todayMs = Date.parse(todayIso);
  let todaySalesPaise = 0;
  let last7DaysSalesPaise = 0;
  const recentSales: StaffRecentSale[] = [];

  const rows = (salesResult.data ?? []) as RecentSaleDbRow[];
  for (const [index, row] of rows.entries()) {
    last7DaysSalesPaise += row.total_paise;
    if (Date.parse(row.created_at) >= todayMs) {
      todaySalesPaise += row.total_paise;
    }
    if (index < 5) {
      const custObj = Array.isArray(row.customers)
        ? row.customers[0]
        : row.customers;
      recentSales.push({
        id: row.id,
        paymentMode: row.payment_mode,
        totalPaise: row.total_paise,
        createdAt: row.created_at,
        customerName: custObj?.name ?? "Walk-in",
      });
    }
  }

  const base = mapStaffRow(staffResult.data as StaffDbRow, todaySalesPaise);
  return {
    member: {
      ...base,
      last7DaysSalesPaise,
      recentSales,
    },
    notFound: false,
    error: null,
  };
}
