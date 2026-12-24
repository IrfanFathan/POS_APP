import { ArrowLeft, UserCircle2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { getBottomNavItems, type ActiveStaff } from "@/lib/auth/permissions";
import { getStaffInitials } from "@/lib/auth/staff-validation";
import { cn } from "@/lib/cn";
import { BottomNav } from "./BottomNav";

export const APP_SHELL_CONTAINER_WIDTH = "max-w-md md:max-w-3xl lg:max-w-5xl";
const BOTTOM_NAV_SLOTS = [0, 1, 2, 3, 4] as const;

type Props = {
  staff: ActiveStaff;
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  headerRight?: ReactNode;
  children: ReactNode;
};

export function AppShell({
  staff,
  title,
  subtitle,
  backHref,
  backLabel = "Back",
  headerRight,
  children,
}: Props) {
  const navItems = getBottomNavItems(staff);
  const staffInitials = getStaffInitials(staff.name);

  return (
    <div
      className={cn(
        "mx-auto flex min-h-dvh w-full flex-col bg-background",
        APP_SHELL_CONTAINER_WIDTH,
      )}
    >
      <header className="sticky top-0 z-20 flex items-center justify-between gap-sm bg-primary px-lg text-on-primary shadow-sm safe-top-header [&_a:focus-visible]:outline-on-primary [&_button:focus-visible]:outline-on-primary">
        <div className="flex min-w-0 items-center gap-sm">
          {backHref && (
            <Link
              href={backHref}
              aria-label={backLabel}
              className="-ml-2 inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-button hover:opacity-90"
            >
              <ArrowLeft className="h-6 w-6" aria-hidden="true" />
            </Link>
          )}
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-headline-md malayalam-text">{title}</h1>
            {subtitle && (
              <p className="truncate text-label-sm malayalam-text opacity-90">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-xs">
          {headerRight}
          <Link
            href="/profile"
            aria-label={`Profile (${staff.name})`}
            className="inline-flex min-h-touch-min min-w-touch-min max-w-[10.5rem] items-center justify-center gap-xs rounded-button px-xs hover:opacity-90"
          >
            <UserCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span
              aria-hidden="true"
              className="inline-flex h-6 min-w-[1.5rem] max-w-[2.75rem] shrink-0 items-center justify-center overflow-hidden rounded-chip bg-on-primary/20 px-xs text-label-sm font-semibold text-on-primary sm:hidden"
            >
              {staffInitials}
            </span>
            <span
              aria-hidden="true"
              className="hidden truncate text-label-md font-semibold text-on-primary malayalam-text sm:inline"
            >
              {staff.name}
            </span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col px-lg pt-md pb-nav-safe">
        {children}
      </main>

      <BottomNav items={navItems} />
    </div>
  );
}

type AppShellSkeletonProps = {
  label: string;
  headerTitleWidth?: string;
  showBackButton?: boolean;
  children: ReactNode;
};

/** Route-transition skeleton matching AppShell width, red header, and bottom dock. */
export function AppShellSkeleton({
  label,
  headerTitleWidth = "w-32",
  showBackButton = false,
  children,
}: AppShellSkeletonProps) {
  return (
    <div
      data-testid="loading-shell"
      className={cn(
        "mx-auto flex min-h-dvh w-full flex-col bg-background",
        APP_SHELL_CONTAINER_WIDTH,
      )}
    >
      <header
        aria-hidden="true"
        className="sticky top-0 z-20 flex items-center justify-between gap-sm bg-primary px-lg text-on-primary shadow-sm safe-top-header"
      >
        <div className="flex min-h-touch-min min-w-0 items-center gap-sm">
          {showBackButton && (
            <Skeleton className="h-6 w-6 shrink-0 rounded-button bg-on-primary/25" />
          )}
          <Skeleton className={cn("h-7 bg-on-primary/25", headerTitleWidth)} />
        </div>
        <div className="flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center">
          <Skeleton className="h-6 w-6 rounded-full bg-on-primary/20" />
        </div>
      </header>

      <main className="flex flex-1 flex-col px-lg pt-md pb-nav-safe">
        <div
          role="status"
          aria-busy="true"
          aria-label={label}
          className="flex flex-1 flex-col gap-md"
        >
          <span className="sr-only">{label}</span>
          {children}
        </div>
      </main>

      <div
        data-testid="loading-bottom-nav"
        aria-hidden="true"
        className={cn(
          "fixed bottom-0 left-0 right-0 z-30 mx-auto w-full border-t border-outline-variant bg-surface shadow-upward pb-safe",
          APP_SHELL_CONTAINER_WIDTH,
        )}
      >
        <div className="grid grid-cols-5 items-center gap-0 px-0.5 py-xs">
          {BOTTOM_NAV_SLOTS.map((slot) => (
            <div
              key={slot}
              className="flex min-h-touch-min flex-col items-center justify-center gap-1 px-0.5 py-xs"
            >
              <Skeleton className="h-5 w-7 rounded-chip" />
              <Skeleton className="h-2.5 w-8" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
