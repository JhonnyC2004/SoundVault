import { getOpenModalCount } from "../utils/modal-manager";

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

const blockedTargetSelector = [
  "button",
  "a",
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  "[role='textbox']",
  "[role='button']",
  "[role='slider']",
  "[role='dialog']",
  "[role='alertdialog']",
  "[role='menu']",
  "[role='menuitem']",
  "[role='listbox']",
  "[role='tablist']",
  "[role='tab']",
].join(", ");

function closestMatches(target: EventTarget | null, selector: string): boolean {
  if (!target) {
    return false;
  }
  if (typeof Element !== "undefined" && target instanceof Element) {
    return Boolean(target.closest(selector));
  }
  return "closest" in target
    && typeof target.closest === "function"
    && Boolean(target.closest(selector));
}

function isScrollableMainFocus(target: EventTarget | null, key: string): boolean {
  if (key !== " " && key !== "ArrowUp" && key !== "ArrowDown") {
    return false;
  }
  if (!target) {
    return false;
  }
  const id = "id" in target && typeof target.id === "string" ? target.id : "";
  return id === "main-content";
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
    || getOpenModalCount() > 0
    || closestMatches(event.target, blockedTargetSelector)
    || isScrollableMainFocus(event.target, event.key)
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
