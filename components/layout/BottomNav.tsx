"use client";

import {
  BarChart3,
  Check,
  MoreHorizontal,
  Package,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import type { BottomNavItem } from "@/lib/auth/permissions";

type Props = {
  items: BottomNavItem[];
};

const GRID_COLS_BY_COUNT: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
};

const MORE_SUBROUTES = ["/more", "/staff", "/store"] as const;

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isNavItemActive(pathname: string, item: BottomNavItem): boolean {
  if (item.key === "more") {
    return MORE_SUBROUTES.some((prefix) =>
      matchesRoutePrefix(pathname, prefix),
    );
  }
  return matchesRoutePrefix(pathname, item.href);
}

function NavIcon({ itemKey }: { itemKey: BottomNavItem["key"] }) {
  switch (itemKey) {
    case "sell":
      return <Store className="h-5 w-5" aria-hidden="true" />;
    case "customers":
      return <Users className="h-5 w-5" aria-hidden="true" />;
    case "products":
      return <Package className="h-5 w-5" aria-hidden="true" />;
    case "reports":
      return <BarChart3 className="h-5 w-5" aria-hidden="true" />;
    case "more":
      return <MoreHorizontal className="h-5 w-5" aria-hidden="true" />;
  }
}

export function BottomNav({ items }: Props) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const syncHeight = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty(
          "--bottom-nav-height",
          `${height}px`,
        );
      }
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--bottom-nav-height");
    };
  }, [items.length]);

  if (items.length === 0) return null;

  const gridColsClass = GRID_COLS_BY_COUNT[items.length] ?? "grid-cols-5";
  const isDenseTabs = items.length >= 5;

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 mx-auto w-full max-w-md border-t border-hairline-soft bg-surface shadow-upward pb-safe md:max-w-3xl lg:max-w-5xl"
    >
      <div
        className={cn(
          "grid items-center py-xs",
          isDenseTabs ? "gap-0 px-0.5" : "gap-0.5 px-xs",
          gridColsClass,
        )}
      >
        {items.map((item) => {
          const isActive = isNavItemActive(pathname, item);

          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex min-h-touch-min min-w-0 flex-col items-center justify-center gap-0.5 rounded-button py-xs transition-colors duration-state-change ease-state-change",
                isDenseTabs ? "px-0.5" : "px-xs",
                isActive
                  ? "text-primary font-semibold"
                  : "text-on-surface-variant hover:text-on-surface",
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-primary"
                />
              )}
              <span
                className={cn(
                  "inline-flex max-w-full items-center justify-center gap-0.5 rounded-chip px-sm py-0.5 transition-colors",
                  isActive && "bg-primary-container/80 text-primary",
                )}
              >
                <NavIcon itemKey={item.key} />
                {isActive && (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
              </span>
              <span
                className={cn(
                  "max-w-full truncate text-label-sm",
                  isDenseTabs && "tracking-normal min-[380px]:tracking-[0.2px]",
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
