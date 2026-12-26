import { ArrowLeft, UserCircle2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/ui/BrandMark";
import { Skeleton } from "@/components/ui/Skeleton";
import { getBottomNavItems, type ActiveStaff } from "@/lib/auth/permissions";
import { cn } from "@/lib/cn";
import { BottomNav } from "./BottomNav";

export const APP_SHELL_CONTAINER_WIDTH = "max-w-md md:max-w-3xl lg:max-w-5xl";
export const APP_SHELL_DASHBOARD_WIDTH = "max-w-md md:max-w-4xl lg:max-w-[1360px]";
const BOTTOM_NAV_SLOTS = [0, 1, 2, 3, 4] as const;

type Props = {
  staff: ActiveStaff;
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  headerRight?: ReactNode;
  containerClassName?: string;
  children: ReactNode;
};

export function AppShell({
  staff,
  title,
  subtitle,
  backHref,
  backLabel = "Back",
  headerRight,
  containerClassName = APP_SHELL_CONTAINER_WIDTH,
  children,
}: Props) {
  const navItems = getBottomNavItems(staff);

  return (
    <div
      className={cn(
        "mx-auto flex min-h-dvh w-full flex-col bg-background",
        containerClassName,
      )}
    >
      <header className="sticky top-0 z-20 flex min-h-[68px] items-center justify-between gap-sm border-b border-hairline-soft bg-surface px-lg text-on-surface safe-top-header">
        <div className="flex min-w-0 items-center gap-sm">
          {backHref ? (
            <Link
              href={backHref}
              aria-label={backLabel}
              className="-ml-1 inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface transition-colors duration-state-change hover:bg-outline-variant/60"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              href="/sell"
              aria-hidden="true"
              tabIndex={-1}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-primary-container/70"
            >
              <BrandMark variant="color" className="h-6 w-6" />
            </Link>
          )}
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-headline-md malayalam-text">{title}</h1>
            {subtitle && (
              <p className="truncate text-label-sm text-on-surface-variant malayalam-text">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-xs">
          {headerRight}
          <Link
            href="/profile"
            className="inline-flex min-h-touch-min min-w-touch-min max-w-[7.5rem] items-center justify-center gap-xs rounded-chip border border-outline-variant bg-surface px-sm text-on-surface shadow-sm transition-shadow duration-state-change hover:shadow-card-float sm:max-w-[11rem]"
          >
            <span className="sr-only">Profile (</span>
            <UserCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate text-label-md font-medium text-on-surface malayalam-text">
              {staff.name}
            </span>
            <span className="sr-only">)</span>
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
  containerClassName?: string;
  children: ReactNode;
};

/** Route-transition skeleton matching AppShell width, white top header, and bottom dock. */
export function AppShellSkeleton({
  label,
  headerTitleWidth = "w-32",
  showBackButton = false,
  containerClassName = APP_SHELL_CONTAINER_WIDTH,
  children,
}: AppShellSkeletonProps) {
  return (
    <div
      data-testid="loading-shell"
      className={cn(
        "mx-auto flex min-h-dvh w-full flex-col bg-background",
        containerClassName,
      )}
    >
      <header
        aria-hidden="true"
        className="sticky top-0 z-20 flex items-center justify-between gap-sm border-b border-outline-variant bg-surface px-lg text-on-surface safe-top-header"
      >
        <div className="flex min-h-touch-min min-w-0 items-center gap-sm">
          {showBackButton && (
            <Skeleton className="h-6 w-6 shrink-0 rounded-full bg-surface-container-high" />
          )}
          <Skeleton className={cn("h-7 bg-surface-container-high", headerTitleWidth)} />
        </div>
        <div className="flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center">
          <Skeleton className="h-8 w-20 rounded-chip bg-surface-container-high" />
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
          "fixed bottom-0 left-0 right-0 z-30 mx-auto w-full border-t border-hairline-soft bg-surface shadow-upward pb-safe",
          APP_SHELL_CONTAINER_WIDTH,
        )}
      >
        <div className="grid grid-cols-5 items-center gap-0 px-0.5 py-1">
          {BOTTOM_NAV_SLOTS.map((slot) => (
            <div
              key={slot}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 px-0.5 py-1"
            >
              <Skeleton className="h-7 w-11 rounded-full" />
              <Skeleton className="h-2.5 w-8" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
