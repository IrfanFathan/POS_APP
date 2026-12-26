import {
  BadgeCheck,
  ChevronRight,
  FolderTree,
  History,
  MessageCircle,
  Printer,
  Store,
  User,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { NoPermission } from "@/components/layout/NoPermission";
import { RoleBadge } from "@/components/staff/RoleBadge";
import { canAccessRoute } from "@/lib/auth/permissions";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStaffInitials } from "@/lib/auth/staff-validation";

export const metadata: Metadata = {
  title: "More — Chicken Shop POS",
};

export default async function MorePage() {
  const { staff, authorized } = await checkRouteAccess("more");

  if (!authorized) {
    return (
      <AppShell staff={staff} title="More" subtitle={staff.storeName}>
        <NoPermission message="Ask the shop owner if you need access to store settings." />
      </AppShell>
    );
  }

  const initials = getStaffInitials(staff.name);

  const showReportsLink = canAccessRoute(staff, "reports");

  return (
    <AppShell staff={staff} title="More" subtitle={staff.storeName}>
      <div className="flex flex-col gap-md">
        <Link
          href="/profile"
          className="flex flex-wrap items-center justify-between gap-md rounded-card border border-outline-variant bg-surface p-md shadow-sm transition-shadow hover:shadow-card-float"
        >
          <div className="flex min-w-0 items-center gap-md">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-title-md text-on-primary"
              aria-hidden="true"
            >
              {initials || "ST"}
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="break-words text-title-lg text-on-surface malayalam-text">
                {staff.name}
              </span>
              <span className="truncate text-body-md text-on-surface-variant tabular-nums">
                +91 {staff.phone}
              </span>
            </div>
          </div>
          <RoleBadge role={staff.role} />
        </Link>

        <section
          aria-label="Store and account settings"
          className="divide-y divide-hairline-soft rounded-card border border-outline-variant bg-surface shadow-sm"
        >
          <Link
            href="/profile"
            className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
          >
            <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
              <User className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="break-words">Profile &amp; change PIN</span>
            </span>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </Link>

          {staff.role === "owner" && (
            <>
              <Link
                href="/staff"
                className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
              >
                <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
                  <BadgeCheck
                    className="h-5 w-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="break-words">Staff</span>
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-on-surface-variant"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/store"
                className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
              >
                <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
                  <Store
                    className="h-5 w-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="break-words">Store details</span>
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-on-surface-variant"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/more/whatsapp"
                className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
              >
                <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
                  <MessageCircle
                    className="h-5 w-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="break-words">WhatsApp &amp; bill settings</span>
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-on-surface-variant"
                  aria-hidden="true"
                />
              </Link>
            </>
          )}

          <Link
            href="/products"
            className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
          >
            <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
              <FolderTree
                className="h-5 w-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span className="break-words">Products &amp; categories</span>
            </span>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </Link>

          {showReportsLink && (
            <Link
              href="/reports"
              className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
            >
              <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
                <History className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="break-words">Sales &amp; reports</span>
              </span>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-on-surface-variant"
                aria-hidden="true"
              />
            </Link>
          )}

          <Link
            href="/more/printer"
            className="flex min-h-[60px] items-center justify-between gap-sm px-lg py-md first:rounded-t-card last:rounded-b-card hover:bg-surface-container"
          >
            <span className="flex min-w-0 items-center gap-md text-title-md text-on-surface">
              <Printer className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="break-words">Printer (Coming later)</span>
            </span>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-on-surface-variant"
              aria-hidden="true"
            />
          </Link>
        </section>

        <LogoutButton />
      </div>
    </AppShell>
  );
}
