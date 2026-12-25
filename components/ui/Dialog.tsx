"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useDialogFocus } from "@/lib/use-dialog-focus";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: ReactNode;
  children?: ReactNode;
  closeLabel?: string;
  closeOnBackdropClick?: boolean;
  className?: string;
};

export function Dialog({
  isOpen,
  onClose,
  title,
  description,
  footer,
  children,
  closeLabel = "Close dialog",
  closeOnBackdropClick = true,
  className,
}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);

  useDialogFocus({
    isOpen,
    onClose,
    containerRef: dialogRef,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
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
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "relative z-10 flex max-h-[85dvh] w-full max-w-[min(24rem,calc(100vw-2rem))] flex-col rounded-lg border border-outline-variant/60 bg-surface p-lg shadow-modal animate-dialog-in focus:outline-none",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-md">
          <div className="flex flex-col gap-xs min-w-0">
            <h2
              id={titleId}
              className="text-title-lg text-on-surface malayalam-text"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="text-body-md text-on-surface-variant malayalam-text"
              >
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="inline-flex min-h-touch-min min-w-touch-min shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {children && (
          <div className="mt-md flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {children}
          </div>
        )}

        {footer && (
          <div className="mt-lg flex flex-wrap items-center justify-end gap-sm border-t border-hairline-soft pt-md">
            {footer}
          </div>
        )}
      </section>
    </div>
  );
}
