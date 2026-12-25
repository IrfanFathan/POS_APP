"use client";

import {
  Boxes,
  LayoutGrid,
  ShoppingBag,
  TrendingUp,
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

function NavIcon({
  itemKey,
  active,
}: {
  itemKey: BottomNavItem["key"];
  active: boolean;
}) {
  const strokeWidth = active ? 2.2 : 1.75;
  switch (itemKey) {
    case "sell":
      return (
        <ShoppingBag
          className="h-5 w-5"
          strokeWidth={strokeWidth}
          aria-hidden="true"
        />
      );
    case "customers":
      return (
        <Users
          className="h-5 w-5"
          strokeWidth={strokeWidth}
          aria-hidden="true"
        />
      );
    case "products":
      return (
        <Boxes
          className="h-5 w-5"
          strokeWidth={strokeWidth}
          aria-hidden="true"
        />
      );
    case "reports":
      return (
        <TrendingUp
          className="h-5 w-5"
          strokeWidth={strokeWidth}
          aria-hidden="true"
        />
      );
    case "more":
      return (
        <LayoutGrid
          className="h-5 w-5"
          strokeWidth={strokeWidth}
          aria-hidden="true"
        />
      );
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
      className="fixed bottom-0 left-0 right-0 z-30 mx-auto w-full max-w-md border-t border-hairline-soft bg-surface/95 backdrop-blur-md shadow-upward pb-safe md:max-w-3xl lg:max-w-5xl print:hidden"
    >
      <div
        className={cn(
          "grid items-center py-1",
          isDenseTabs ? "gap-0 px-0.5" : "gap-1 px-xs",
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
                "group relative flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-card py-1 transition-colors duration-state-change ease-state-change",
                isDenseTabs ? "px-0.5" : "px-xs",
                isActive
                  ? "text-primary-active font-semibold"
                  : "text-on-surface-variant font-medium hover:text-on-surface",
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-7 rounded-full bg-primary"
                />
              )}
              <span
                className={cn(
                  "inline-flex h-7 w-11 max-w-full items-center justify-center rounded-full transition-colors duration-state-change",
                  isActive
                    ? "bg-primary text-on-primary shadow-sm"
                    : "group-hover:bg-surface-container",
                )}
              >
                <NavIcon itemKey={item.key} active={isActive} />
              </span>
              <span
                className={cn(
                  "max-w-full truncate text-[10px] leading-[1.35] malayalam-text min-[360px]:text-label-sm",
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
