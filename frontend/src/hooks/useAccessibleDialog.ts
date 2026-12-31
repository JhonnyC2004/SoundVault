import { useEffect, useId, useRef, type RefObject } from "react";

import {
  hasOpenPopover,
  isTopModalLayer,
  popModalLayer,
  pushModalLayer,
} from "../utils/modal-manager";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function isVisibleFocusable(element: HTMLElement): boolean {
  if (element.hasAttribute("inert") || element.getAttribute("aria-hidden") === "true") {
    return false;
  }
  if (typeof element.getClientRects === "function") {
    return element.getClientRects().length > 0;
  }
  return element.offsetParent !== null;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const modalFocusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter(isVisibleFocusable);
  const toastHost = document.querySelector<HTMLElement>(".toast-host");
  const toastActions = toastHost
    ? Array.from(toastHost.querySelectorAll<HTMLElement>(".toast-action, .toast-close"))
      .filter(isVisibleFocusable)
    : [];
  return [...modalFocusable, ...toastActions];
}

export interface AccessibleDialogOptions {
  open: boolean;
  onClose: () => void;
  /**
   * Optional interceptor run before closing on Escape (e.g., to close an inner popover menu first).
   * Return true if the Escape key was consumed and the dialog should remain open.
   */
  onEscapeIntercept?: () => boolean;
  /**
   * When true, global player transport shortcuts remain active while this layer is topmost
   * (e.g. NowPlayingSheet). Child modals pushed on top still block shortcuts.
   */
  allowPlayerShortcuts?: boolean;
}

/**
 * Manages modal layer stacking, single-layer Escape handling, background `inert`,
 * Tab focus trapping, initial focus placement, and focus restoration on close.
 */
export function useAccessibleDialog({
  open,
  onClose,
  onEscapeIntercept,
  allowPlayerShortcuts = false,
}: AccessibleDialogOptions): RefObject<HTMLDivElement | null> {
  const modalId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const interceptRef = useRef(onEscapeIntercept);
  onCloseRef.current = onClose;
  interceptRef.current = onEscapeIntercept;

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    pushModalLayer(modalId, containerRef.current, { allowPlayerShortcuts });

    const frame = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) {
        return;
      }
      if (container.contains(document.activeElement)) {
        return;
      }
      const focusable = getFocusableElements(container);
      (focusable[0] ?? container).focus();
    });

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!isTopModalLayer(modalId) || hasOpenPopover()) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (interceptRef.current?.()) {
          return;
        }
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab") {
        const container = containerRef.current;
        if (!container) {
          return;
        }
        const focusable = getFocusableElements(container);
        if (focusable.length === 0) {
          event.preventDefault();
          container.focus();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !focusable.includes(active as HTMLElement)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !focusable.includes(active as HTMLElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown, true);
      popModalLayer(modalId);
      const canRestore = previousFocus !== null
        && document.body.contains(previousFocus)
        && !previousFocus.matches(":disabled")
        && previousFocus.getAttribute("aria-disabled") !== "true"
        && previousFocus.offsetParent !== null;
      if (canRestore) {
        previousFocus.focus();
      } else {
        document.getElementById("main-content")?.focus();
      }
    };
  }, [open, modalId, allowPlayerShortcuts]);

  return containerRef;
}
