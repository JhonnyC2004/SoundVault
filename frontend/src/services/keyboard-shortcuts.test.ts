import { describe, expect, it, vi } from "vitest";

import {
  handlePlayerShortcut,
  type PlayerShortcutEvent,
} from "./keyboard-shortcuts";

function shortcutEvent(
  key: string,
  options: Partial<PlayerShortcutEvent> = {},
): PlayerShortcutEvent {
  const event: PlayerShortcutEvent = {
    key,
    target: null,
    defaultPrevented: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...options,
  };
  return event;
}

describe("player keyboard shortcuts", () => {
  it("maps playback, seek, volume, mute, and repeat actions", () => {
    const actions = {
      togglePlayback: vi.fn(),
      seekBy: vi.fn(),
      changeVolumeBy: vi.fn(),
      toggleMute: vi.fn(),
      cycleRepeatMode: vi.fn(),
    };

    for (const [key, action] of [
      [" ", actions.togglePlayback],
      ["ArrowLeft", actions.seekBy],
      ["ArrowRight", actions.seekBy],
      ["ArrowDown", actions.changeVolumeBy],
      ["ArrowUp", actions.changeVolumeBy],
      ["M", actions.toggleMute],
      ["L", actions.cycleRepeatMode],
    ] as const) {
      expect(handlePlayerShortcut(shortcutEvent(key), actions)).toBe(true);
      expect(action).toHaveBeenCalled();
    }

    expect(actions.seekBy).toHaveBeenNthCalledWith(1, -5);
    expect(actions.seekBy).toHaveBeenNthCalledWith(2, 5);
    expect(actions.changeVolumeBy).toHaveBeenNthCalledWith(1, -0.05);
    expect(actions.changeVolumeBy).toHaveBeenNthCalledWith(2, 0.05);
  });

  it("does not intercept editable targets, modified keys, or prevented events", () => {
    const actions = {
      togglePlayback: vi.fn(),
      seekBy: vi.fn(),
      changeVolumeBy: vi.fn(),
      toggleMute: vi.fn(),
      cycleRepeatMode: vi.fn(),
    };
    const editableTarget = Object.assign(new EventTarget(), {
      closest: () => ({ matches: true }),
    });

    expect(handlePlayerShortcut(shortcutEvent(" ", {
      target: editableTarget,
    }), actions)).toBe(false);
    expect(handlePlayerShortcut(shortcutEvent(" ", { ctrlKey: true }), actions)).toBe(false);
    expect(handlePlayerShortcut(shortcutEvent(" ", { defaultPrevented: true }), actions)).toBe(false);
    expect(actions.togglePlayback).not.toHaveBeenCalled();
  });

  it("does not hijack Space or vertical arrows when #main-content is focused", () => {
    const actions = {
      togglePlayback: vi.fn(),
      seekBy: vi.fn(),
      changeVolumeBy: vi.fn(),
      toggleMute: vi.fn(),
      cycleRepeatMode: vi.fn(),
    };
    const mainTarget = Object.assign(new EventTarget(), {
      id: "main-content",
      closest: () => null,
    });

    expect(handlePlayerShortcut(shortcutEvent(" ", { target: mainTarget }), actions)).toBe(false);
    expect(handlePlayerShortcut(shortcutEvent("ArrowDown", { target: mainTarget }), actions)).toBe(false);
    expect(handlePlayerShortcut(shortcutEvent("ArrowUp", { target: mainTarget }), actions)).toBe(false);
    expect(actions.togglePlayback).not.toHaveBeenCalled();
    expect(actions.changeVolumeBy).not.toHaveBeenCalled();
  });

  it("supports next, previous, and search focus shortcuts", () => {
    const actions = {
      togglePlayback: vi.fn(),
      seekBy: vi.fn(),
      changeVolumeBy: vi.fn(),
      toggleMute: vi.fn(),
      cycleRepeatMode: vi.fn(),
      nextTrack: vi.fn(),
      previousTrack: vi.fn(),
      focusSearch: vi.fn(),
    };

    expect(handlePlayerShortcut(shortcutEvent("n"), actions)).toBe(true);
    expect(handlePlayerShortcut(shortcutEvent("P"), actions)).toBe(true);
    expect(handlePlayerShortcut(shortcutEvent("/"), actions)).toBe(true);
    expect(actions.nextTrack).toHaveBeenCalledTimes(1);
    expect(actions.previousTrack).toHaveBeenCalledTimes(1);
    expect(actions.focusSearch).toHaveBeenCalledTimes(1);
  });
});
