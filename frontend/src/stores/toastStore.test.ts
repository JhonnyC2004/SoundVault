import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ACTION_TOAST_DURATION_MS,
  DEFAULT_TOAST_DURATION_MS,
  ToastStore,
} from "./toastStore";

describe("ToastStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a toast and auto-dismisses it after 3200ms", () => {
    const store = new ToastStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const id = store.showToast("Añadida a la cola: Sol");
    expect(id).not.toBe("");
    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.message).toBe("Añadida a la cola: Sol");
    expect(listener).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(DEFAULT_TOAST_DURATION_MS - 1);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("allows manual dismissal and clears pending timer", () => {
    const store = new ToastStore();
    const id = store.showToast("Cola vaciada.");
    expect(store.getSnapshot()).toHaveLength(1);

    store.dismissToast(id);
    expect(store.getSnapshot()).toHaveLength(0);

    // Advancing timers should not throw or emit extra updates.
    const listener = vi.fn();
    store.subscribe(listener);
    vi.advanceTimersByTime(DEFAULT_TOAST_DURATION_MS * 2);
    expect(listener).not.toHaveBeenCalled();
  });

  it("ignores blank messages and trims whitespace", () => {
    const store = new ToastStore();
    expect(store.showToast("   ")).toBe("");
    expect(store.getSnapshot()).toHaveLength(0);

    store.showToast("  Guardado  ");
    expect(store.getSnapshot()[0]?.message).toBe("Guardado");
  });

  it("pauses auto-dismiss while hovered or focused and resumes afterward", () => {
    const store = new ToastStore();
    const id = store.showToast("Identificador copiado.");

    vi.advanceTimersByTime(1500);
    store.pauseToast(id);

    vi.advanceTimersByTime(DEFAULT_TOAST_DURATION_MS * 2);
    expect(store.getSnapshot()).toHaveLength(1);

    store.resumeToast(id, 1200);
    vi.advanceTimersByTime(1199);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("caps visible toasts at 3 and clears timers on clearAll", () => {
    const store = new ToastStore();
    store.showToast("Uno");
    store.showToast("Dos");
    store.showToast("Tres");
    store.showToast("Cuatro");

    expect(store.getSnapshot().map((item) => item.message)).toEqual([
      "Dos",
      "Tres",
      "Cuatro",
    ]);

    store.clearAll();
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it("supports an optional action button with extended default duration", () => {
    const store = new ToastStore();
    const onAction = vi.fn();

    const id = store.showToast("Quitada de favoritos.", {
      action: { label: "Deshacer", onAction },
    });
    expect(id).not.toBe("");
    expect(store.getSnapshot()[0]?.action?.label).toBe("Deshacer");

    vi.advanceTimersByTime(DEFAULT_TOAST_DURATION_MS);
    expect(store.getSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(ACTION_TOAST_DURATION_MS - DEFAULT_TOAST_DURATION_MS);
    expect(store.getSnapshot()).toHaveLength(0);
  });
});
