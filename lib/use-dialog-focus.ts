import { useEffect, useRef } from "react";
import type { RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const activeDialogStack: HTMLElement[] = [];

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      !el.hasAttribute("disabled") &&
      !el.hasAttribute("hidden") &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.closest('[aria-hidden="true"]'),
  );
}

type UseDialogFocusOptions = {
  isOpen: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Traps keyboard focus inside the topmost open dialog/sheet, closes on Escape,
 * and returns focus to the triggering element on close.
 */
export function useDialogFocus({
  isOpen,
  onClose,
  containerRef,
  initialFocusRef,
}: UseDialogFocusOptions): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const container = containerRef.current;
    if (!container) return;

    const active = document.activeElement;
    previousFocusRef.current = active instanceof HTMLElement ? active : null;
    activeDialogStack.push(container);

    const target =
      initialFocusRef?.current ??
      getFocusableElements(container)[0] ??
      container;
    target.focus();

    function handleKeyDown(event: KeyboardEvent): void {
      const currentContainer = containerRef.current;
      if (!currentContainer) return;

      const topmost = activeDialogStack[activeDialogStack.length - 1];
      if (topmost !== currentContainer) return;

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = getFocusableElements(currentContainer);
      if (focusables.length === 0) {
        event.preventDefault();
        currentContainer.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;

      if (event.shiftKey) {
        if (
          document.activeElement === first ||
          !currentContainer.contains(document.activeElement)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !currentContainer.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const idx = activeDialogStack.lastIndexOf(container);
      if (idx !== -1) {
        activeDialogStack.splice(idx, 1);
      }
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [isOpen, containerRef, initialFocusRef]);
}
