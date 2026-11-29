export interface PlayerShortcutActions {
  togglePlayback(): void;
  seekBy(seconds: number): void;
  changeVolumeBy(amount: number): void;
  toggleMute(): void;
  cycleRepeatMode(): void;
}

export interface PlayerShortcutEvent {
  key: string;
  target: EventTarget | null;
  defaultPrevented: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  preventDefault(): void;
}

const editableSelector =
  "button, a, input, textarea, select, [contenteditable='true'], [role='textbox'], [role='button'], [role='slider']";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target) {
    return false;
  }
  if (typeof Element !== "undefined" && target instanceof Element) {
    return Boolean(target.closest(editableSelector));
  }
  return "closest" in target
    && typeof target.closest === "function"
    && Boolean(target.closest(editableSelector));
}

export function handlePlayerShortcut(
  event: PlayerShortcutEvent,
  actions: PlayerShortcutActions,
): boolean {
  if (
    event.defaultPrevented
    || event.altKey
    || event.ctrlKey
    || event.metaKey
    || isEditableTarget(event.target)
  ) {
    return false;
  }

  switch (event.key) {
    case " ":
      actions.togglePlayback();
      break;
    case "ArrowLeft":
      actions.seekBy(-5);
      break;
    case "ArrowRight":
      actions.seekBy(5);
      break;
    case "ArrowDown":
      actions.changeVolumeBy(-0.05);
      break;
    case "ArrowUp":
      actions.changeVolumeBy(0.05);
      break;
    case "m":
    case "M":
      actions.toggleMute();
      break;
    case "l":
    case "L":
      actions.cycleRepeatMode();
      break;
    default:
      return false;
  }

  event.preventDefault();
  return true;
}

export function installPlayerShortcuts(
  target: Window,
  actions: PlayerShortcutActions,
): () => void {
  const listener = (event: KeyboardEvent): void => {
    handlePlayerShortcut(event, actions);
  };
  target.addEventListener("keydown", listener);
  return () => target.removeEventListener("keydown", listener);
}
