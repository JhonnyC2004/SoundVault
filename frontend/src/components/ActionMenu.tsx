import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { popPopoverLayer, pushPopoverLayer } from "../utils/modal-manager";
import { IconMoreHorizontal } from "./Icons";

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

interface MenuCoords {
  top: number;
  left: number;
}

const VIEWPORT_MARGIN = 12;
const MENU_GAP = 6;
const ESTIMATED_WIDTH = 220;

export default function ActionMenu({
  label,
  items,
  buttonClassName = "icon-button",
}: {
  label: string;
  items: readonly ActionMenuItem[];
  buttonClassName?: string;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const visibleItems = items.filter((item) => item.label.trim().length > 0);

  const positionMenu = (): void => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const menuEl = menuRef.current;
    const width = menuEl?.offsetWidth || ESTIMATED_WIDTH;
    const height = menuEl?.offsetHeight || Math.max(52, visibleItems.length * 46 + 12);

    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldFlipUp = spaceBelow < height + VIEWPORT_MARGIN && rect.top > height + VIEWPORT_MARGIN;
    const rawTop = shouldFlipUp ? rect.top - height - MENU_GAP : rect.bottom + MENU_GAP;
    const top = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawTop, window.innerHeight - height - VIEWPORT_MARGIN),
    );

    const rawLeft = rect.right - width;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawLeft, window.innerWidth - width - VIEWPORT_MARGIN),
    );

    setCoords({ top, left });
  };

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    positionMenu();
    const firstEnabled = menuRef.current?.querySelector<HTMLButtonElement>(
      "[role='menuitem']:not([disabled])",
    );
    firstEnabled?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    pushPopoverLayer(menuId);

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (
        menuRef.current?.contains(target)
        || triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScroll = (event: Event): void => {
      const target = event.target;
      if (
        target === document
        || target === window
        || (target instanceof Node && triggerRef.current && target.contains(triggerRef.current))
      ) {
        setOpen(false);
      }
    };

    const handleResize = (): void => {
      setOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      popPopoverLayer(menuId);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [open, menuId]);

  if (visibleItems.length === 0) {
    return null;
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "[role='menuitem']:not([disabled])",
      ),
    );
    if (buttons.length === 0) {
      return;
    }
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      buttons[(currentIndex + 1) % buttons.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      buttons[(currentIndex - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (event.key === "Tab") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <IconMoreHorizontal size={18} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          className="action-menu-popover"
          role="menu"
          aria-label={label}
          style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={handleMenuKeyDown}
        >
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={item.danger ? "action-menu-item is-danger" : "action-menu-item"}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
                triggerRef.current?.focus();
              }}
            >
              {item.icon && <span className="action-menu-icon" aria-hidden="true">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
