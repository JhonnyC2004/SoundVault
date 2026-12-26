import type { KeyboardEvent } from "react";

/**
 * Shared WAI-ARIA Tabs roving keyboard handler for horizontal tablists.
 */
export function handleTabListKeyDown<T extends string>(
  event: KeyboardEvent<HTMLDivElement>,
  tabs: readonly T[],
  current: T,
  onSelect: (next: T) => void,
): void {
  const currentIndex = tabs.indexOf(current);
  if (currentIndex < 0) {
    return;
  }

  let nextIndex: number;
  switch (event.key) {
    case "ArrowRight":
      nextIndex = (currentIndex + 1) % tabs.length;
      break;
    case "ArrowLeft":
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      break;
    case "Home":
      nextIndex = 0;
      break;
    case "End":
      nextIndex = tabs.length - 1;
      break;
    default:
      return;
  }

  event.preventDefault();
  const nextTab = tabs[nextIndex];
  if (nextTab === undefined) {
    return;
  }
  onSelect(nextTab);
  const tabButtons = event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='tab']");
  tabButtons[nextIndex]?.focus();
}
