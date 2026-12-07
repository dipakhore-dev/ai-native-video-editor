import { useEffect, useRef } from "react";
import type { RefObject } from "react";

const openDialogStack: HTMLElement[] = [];

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]:not([tabindex="-1"])',
].join(", ");

function isElementVisible(el: HTMLElement): boolean {
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (el.offsetParent !== null) return true;
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden" && style.position === "fixed";
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((node) => !node.hasAttribute("disabled") && isElementVisible(node));
}

export interface UseDialogAccessibilityOptions {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose?: () => void;
  disableEscape?: boolean;
}

export function useDialogAccessibility({
  open,
  containerRef,
  onClose,
  disableEscape = false,
}: UseDialogAccessibilityOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const disableEscapeRef = useRef(disableEscape);
  disableEscapeRef.current = disableEscape;

  const previousActiveRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const container = containerRef.current;
    if (!container) return;

    previousActiveRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!openDialogStack.includes(container)) {
      openDialogStack.push(container);
    }

    const focusInitial = () => {
      if (!container.isConnected) return;
      const active = document.activeElement;
      if (active instanceof Node && container.contains(active)) {
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        if (!container.hasAttribute("tabindex")) {
          container.setAttribute("tabindex", "-1");
        }
        container.focus({ preventScroll: true });
      }
    };

    const rafId = window.requestAnimationFrame(focusInitial);

    const isTopMostDialog = () =>
      openDialogStack.length > 0 && openDialogStack[openDialogStack.length - 1] === container;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopMostDialog()) return;

      if (e.key === "Escape") {
        if (!disableEscapeRef.current && onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === "Tab") {
        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus({ preventScroll: true });
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!(active instanceof HTMLElement) || !container.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus({ preventScroll: true });
          return;
        }

        if (e.shiftKey) {
          if (active === first || active === container) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isTopMostDialog()) return;
      const target = e.target;
      if (target instanceof Node && !container.contains(target)) {
        const focusables = getFocusableElements(container);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        } else {
          container.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("focusin", handleFocusIn, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("focusin", handleFocusIn, true);

      const idx = openDialogStack.indexOf(container);
      if (idx !== -1) {
        openDialogStack.splice(idx, 1);
      }

      const prev = previousActiveRef.current;
      previousActiveRef.current = null;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => {
          if (prev.isConnected) {
            prev.focus({ preventScroll: true });
          }
        });
      }
    };
  }, [open, containerRef]);
}
