const modalStack: string[] = [];

function syncBackgroundInert(): void {
  if (typeof document === "undefined") {
    return;
  }
  const backgroundRoot = document.querySelector<HTMLElement>("[data-modal-inert-root]");
  if (!backgroundRoot) {
    return;
  }
  const hasModal = modalStack.length > 0;
  if (hasModal) {
    backgroundRoot.setAttribute("inert", "");
    backgroundRoot.setAttribute("aria-hidden", "true");
  } else {
    backgroundRoot.removeAttribute("inert");
    backgroundRoot.removeAttribute("aria-hidden");
  }
}

export function pushModalLayer(id: string): void {
  if (!modalStack.includes(id)) {
    modalStack.push(id);
  }
  syncBackgroundInert();
}

export function popModalLayer(id: string): void {
  const index = modalStack.lastIndexOf(id);
  if (index >= 0) {
    modalStack.splice(index, 1);
  }
  syncBackgroundInert();
}

export function isTopModalLayer(id: string): boolean {
  return modalStack.length > 0 && modalStack[modalStack.length - 1] === id;
}

export function getOpenModalCount(): number {
  return modalStack.length;
}
