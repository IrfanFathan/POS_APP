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
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  closeLabel?: string;
  closeOnBackdropClick?: boolean;
  disableClose?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
};

export function BottomSheet({
  isOpen,
  onClose,
  title,
  subtitle,
  headerExtra,
  footer,
  children,
  closeLabel = "Close sheet",
  closeOnBackdropClick = true,
  disableClose = false,
  initialFocusRef,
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
          className="fixed inset-0 bg-on-surface/50 cursor-default"
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-on-surface/50"
        />
      )}

      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative z-10 mx-auto flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-card bg-surface shadow-upward transition-transform duration-surface-enter ease-surface-enter focus:outline-none",
          className,
        )}
      >
        <div className="shrink-0 px-lg pt-sm pb-md border-b border-outline-variant">
          <div
            className="mx-auto mb-sm h-1 w-10 rounded-full bg-outline-variant"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-md">
            <div className="flex items-center gap-md min-w-0">
              {headerExtra}
              <div className="flex flex-col min-w-0">
                <h2
                  id={titleId}
                  className="text-title-lg text-on-surface malayalam-text"
                >
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-label-md text-primary tabular-nums">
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
              className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-button border border-outline bg-surface text-on-surface hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className={cn(
            "flex-1 min-h-0 overflow-y-auto px-lg py-md",
            !footer && "safe-bottom-bar",
          )}
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-outline-variant bg-surface px-lg pt-md safe-bottom-bar">
            {footer}
          </div>
        )}
      </section>
    </div>
  );
}
