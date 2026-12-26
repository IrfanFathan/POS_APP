"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { cn } from "@/lib/cn";
import { useDialogFocus } from "@/lib/use-dialog-focus";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  subtitleClassName?: string;
  headerExtra?: ReactNode;
  pinnedSubheader?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  closeLabel?: string;
  closeOnBackdropClick?: boolean;
  disableClose?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  compact?: boolean;
  size?: "md" | "lg";
  className?: string;
};

export function BottomSheet({
  isOpen,
  onClose,
  title,
  subtitle,
  subtitleClassName,
  headerExtra,
  pinnedSubheader,
  footer,
  children,
  closeLabel = "Close sheet",
  closeOnBackdropClick = true,
  disableClose = false,
  initialFocusRef,
  compact = false,
  size = "md",
  className,
}: Props) {
  const titleId = useId();
  const sheetRef = useRef<HTMLElement>(null);

  useDialogFocus({
    isOpen,
    onClose,
    containerRef: sheetRef,
    initialFocusRef,
  });

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {closeOnBackdropClick ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 cursor-default bg-black/40 backdrop-blur-[4px] animate-backdrop-in"
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/40 backdrop-blur-[4px] animate-backdrop-in"
        />
      )}

      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative z-10 mx-auto flex max-h-[90dvh] w-full flex-col rounded-t-lg border border-b-0 border-outline-variant/60 bg-surface shadow-modal animate-sheet-up focus:outline-none",
          compact && "compact-sheet-surface",
          size === "lg" ? "max-w-md md:max-w-2xl" : "max-w-md",
          className,
        )}
      >
        <div
          className={cn(
            "shrink-0 border-b border-hairline-soft px-lg",
            compact ? "py-1" : "pt-sm pb-md",
          )}
        >
          <div
            className={cn(
              "mx-auto h-1 w-10 rounded-full bg-outline/50",
              compact ? "mb-0.5" : "mb-sm",
            )}
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-md">
            <div className="flex items-center gap-sm min-w-0">
              {headerExtra}
              <div className="flex flex-col min-w-0">
                <h2
                  id={titleId}
                  className={cn(
                    "text-on-surface malayalam-text",
                    compact ? "line-clamp-2 text-title-md" : "text-title-lg",
                  )}
                >
                  {title}
                </h2>
                {subtitle && (
                  <p
                    className={cn(
                      "text-label-md tabular-nums malayalam-text",
                      compact ? "break-words" : "truncate",
                      subtitleClassName || "text-on-surface-variant",
                    )}
                  >
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label={closeLabel}
              disabled={disableClose}
              onClick={onClose}
              className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          {pinnedSubheader && (
            <div
              data-pinned-top="true"
              className={compact ? "mt-1" : "mt-sm"}
            >
              {pinnedSubheader}
            </div>
          )}
        </div>

        <div
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overscroll-contain px-lg",
            compact ? "py-0.5" : "py-md",
            !footer && "safe-bottom-bar",
          )}
        >
          {children}
        </div>

        {footer && (
          <div
            data-testid="sheet-footer"
            className={cn(
              "shrink-0 border-t border-hairline-soft bg-surface px-lg",
              compact
                ? "pt-1 pb-[calc(var(--space-xs)+env(safe-area-inset-bottom))]"
                : "pt-md safe-bottom-bar",
            )}
          >
            {footer}
          </div>
        )}
      </section>
    </div>
  );
}
