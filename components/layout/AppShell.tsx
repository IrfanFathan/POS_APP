import { ArrowLeft, UserCircle2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { getBottomNavItems, type ActiveStaff } from "@/lib/auth/permissions";
import { BottomNav } from "./BottomNav";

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

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background md:max-w-3xl lg:max-w-5xl">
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
            className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button hover:opacity-90"
          >
            <UserCircle2 className="h-6 w-6" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col px-lg py-md pb-nav-safe">
        {children}
      </main>

      <BottomNav items={navItems} />
    </div>
  );
}
