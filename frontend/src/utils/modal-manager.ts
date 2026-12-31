interface ModalLayerEntry {
  id: string;
  element: HTMLElement | null;
  allowPlayerShortcuts: boolean;
}

export interface ModalLayerOptions {
  allowPlayerShortcuts?: boolean;
}

const modalStack: ModalLayerEntry[] = [];
const openPopovers = new Set<string>();

function resolveLayerRoot(entry: ModalLayerEntry): HTMLElement | null {
  if (!entry.element) {
    return null;
  }
  return entry.element.closest<HTMLElement>("[role='dialog'], [role='alertdialog']")
    ?? entry.element;
}

function setInert(element: HTMLElement | null, value: boolean): void {
  if (!element) {
    return;
  }
  if (value) {
    element.setAttribute("inert", "");
    element.setAttribute("aria-hidden", "true");
  } else {
    element.removeAttribute("inert");
    element.removeAttribute("aria-hidden");
  }
}

function syncBackgroundInert(): void {
  if (typeof document === "undefined") {
    return;
  }
  const hasModal = modalStack.length > 0;
  if (hasModal) {
    document.documentElement.dataset.modalOpen = "true";
  } else {
    delete document.documentElement.dataset.modalOpen;
  }
  const backgroundRoot = document.querySelector<HTMLElement>("[data-modal-inert-root]");
  setInert(backgroundRoot, hasModal);
  const skipLink = document.querySelector<HTMLElement>(".skip-link");
  setInert(skipLink, hasModal);

  for (let index = 0; index < modalStack.length; index += 1) {
    const isTop = index === modalStack.length - 1;
    setInert(resolveLayerRoot(modalStack[index]!), !isTop);
  }
}

export function pushModalLayer(
  id: string,
  element: HTMLElement | null = null,
  options: ModalLayerOptions = {},
): void {
  const allowPlayerShortcuts = Boolean(options.allowPlayerShortcuts);
  const existing = modalStack.find((entry) => entry.id === id);
  if (existing) {
    existing.element = element;
    existing.allowPlayerShortcuts = allowPlayerShortcuts;
  } else {
    modalStack.push({ id, element, allowPlayerShortcuts });
  }
  syncBackgroundInert();
}

export function popModalLayer(id: string): void {
  let index = -1;
  for (let cursor = modalStack.length - 1; cursor >= 0; cursor -= 1) {
    if (modalStack[cursor]?.id === id) {
      index = cursor;
      break;
    }
  }
  if (index >= 0) {
    const [removed] = modalStack.splice(index, 1);
    if (removed) {
      setInert(resolveLayerRoot(removed), false);
    }
  }
  syncBackgroundInert();
}

export function isTopModalLayer(id: string): boolean {
  return modalStack.length > 0 && modalStack[modalStack.length - 1]?.id === id;
}

export function getOpenModalCount(): number {
  return modalStack.length;
}

export function arePlayerShortcutsBlocked(): boolean {
  if (openPopovers.size > 0) {
    return true;
  }
  if (modalStack.length === 0) {
    return false;
  }
  return !modalStack[modalStack.length - 1]?.allowPlayerShortcuts;
}

export function pushPopoverLayer(id: string): void {
  openPopovers.add(id);
}

export function popPopoverLayer(id: string): void {
  openPopovers.delete(id);
}

export function hasOpenPopover(): boolean {
  return openPopovers.size > 0;
}
