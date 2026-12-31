import { afterEach, describe, expect, it, vi } from "vitest";

import {
  arePlayerShortcutsBlocked,
  getOpenModalCount,
  hasOpenPopover,
  isTopModalLayer,
  popModalLayer,
  popPopoverLayer,
  pushModalLayer,
  pushPopoverLayer,
} from "./modal-manager";

function createFakeElement(attrs: Record<string, string> = {}, parent: HTMLElement | null = null) {
  const map = new Map<string, string>(Object.entries(attrs));
  const element = {
    setAttribute(name: string, value: string) {
      map.set(name, value);
    },
    getAttribute(name: string) {
      return map.get(name) ?? null;
    },
    hasAttribute(name: string) {
      return map.has(name);
    },
    removeAttribute(name: string) {
      map.delete(name);
    },
    closest(selector: string) {
      if (selector.includes("role='dialog'") && map.get("role") === "dialog") {
        return element;
      }
      if (selector.includes("role='alertdialog'") && map.get("role") === "alertdialog") {
        return element;
      }
      return parent ? (parent as unknown as { closest(sel: string): unknown }).closest(selector) : null;
    },
  };
  return element as unknown as HTMLElement;
}

describe("modal-manager", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tracks nested dialog layers so only the topmost modal handles Escape", () => {
    pushModalLayer("sheet-base");
    expect(isTopModalLayer("sheet-base")).toBe(true);
    expect(getOpenModalCount()).toBe(1);

    pushModalLayer("sheet-child");
    expect(isTopModalLayer("sheet-base")).toBe(false);
    expect(isTopModalLayer("sheet-child")).toBe(true);
    expect(getOpenModalCount()).toBe(2);

    popModalLayer("sheet-child");
    expect(isTopModalLayer("sheet-base")).toBe(true);
    expect(getOpenModalCount()).toBe(1);

    popModalLayer("sheet-base");
    expect(isTopModalLayer("sheet-base")).toBe(false);
    expect(getOpenModalCount()).toBe(0);
  });

  it("marks lower dialog layers and background root inert and tracks dataset.modalOpen", () => {
    const bgRoot = createFakeElement({ "data-modal-inert-root": "" });
    const baseBackdrop = createFakeElement({ role: "dialog" });
    const baseInner = createFakeElement({}, baseBackdrop);
    const childBackdrop = createFakeElement({ role: "alertdialog" });
    const childInner = createFakeElement({}, childBackdrop);
    const dataset: Record<string, string | undefined> = {};

    vi.stubGlobal("document", {
      documentElement: { dataset },
      querySelector: (selector: string) => (selector === "[data-modal-inert-root]" ? bgRoot : null),
    });

    pushModalLayer("base-el", baseInner);
    expect(dataset.modalOpen).toBe("true");
    expect(bgRoot.hasAttribute("inert")).toBe(true);
    expect(baseBackdrop.hasAttribute("inert")).toBe(false);

    pushModalLayer("child-el", childInner);
    expect(baseBackdrop.hasAttribute("inert")).toBe(true);
    expect(baseBackdrop.getAttribute("aria-hidden")).toBe("true");
    expect(childBackdrop.hasAttribute("inert")).toBe(false);

    popModalLayer("child-el");
    expect(baseBackdrop.hasAttribute("inert")).toBe(false);
    expect(baseBackdrop.getAttribute("aria-hidden")).toBeNull();
    expect(dataset.modalOpen).toBe("true");

    popModalLayer("base-el");
    expect(bgRoot.hasAttribute("inert")).toBe(false);
    expect(dataset.modalOpen).toBeUndefined();
  });

  it("allows player shortcuts only when the topmost modal opts in", () => {
    expect(arePlayerShortcutsBlocked()).toBe(false);

    pushModalLayer("now-playing", null, { allowPlayerShortcuts: true });
    expect(arePlayerShortcutsBlocked()).toBe(false);

    pushModalLayer("child-form", null, { allowPlayerShortcuts: false });
    expect(arePlayerShortcutsBlocked()).toBe(true);

    popModalLayer("child-form");
    expect(arePlayerShortcutsBlocked()).toBe(false);

    popModalLayer("now-playing");
    expect(arePlayerShortcutsBlocked()).toBe(false);
  });

  it("tracks open popovers and blocks dialog Escape/shortcuts while a popover is open", () => {
    pushModalLayer("now-playing", null, { allowPlayerShortcuts: true });
    expect(hasOpenPopover()).toBe(false);
    expect(arePlayerShortcutsBlocked()).toBe(false);

    pushPopoverLayer("action-menu-1");
    expect(hasOpenPopover()).toBe(true);
    expect(arePlayerShortcutsBlocked()).toBe(true);

    popPopoverLayer("action-menu-1");
    expect(hasOpenPopover()).toBe(false);
    expect(arePlayerShortcutsBlocked()).toBe(false);

    popModalLayer("now-playing");
  });
});
