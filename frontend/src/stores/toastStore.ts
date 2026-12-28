import { useSyncExternalStore } from "react";

export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  action?: ToastAction;
}

export interface ShowToastOptions {
  durationMs?: number;
  action?: ToastAction;
}

export const DEFAULT_TOAST_DURATION_MS = 3200;
export const ACTION_TOAST_DURATION_MS = 5000;
const MAX_VISIBLE_TOASTS = 3;

type ToastListener = () => void;

export class ToastStore {
  private items: ToastItem[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<ToastListener>();
  private counter = 0;

  getSnapshot = (): ToastItem[] => this.items;

  subscribe = (listener: ToastListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  showToast = (
    message: string,
    options?: number | ShowToastOptions,
  ): string => {
    const text = message.trim();
    if (!text) {
      return "";
    }
    const action = typeof options === "object" ? options.action : undefined;
    const durationMs = typeof options === "number"
      ? options
      : (options?.durationMs ?? (action ? ACTION_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS));
    this.counter += 1;
    const id = `toast-${this.counter}`;
    const item: ToastItem = action ? { id, message: text, action } : { id, message: text };
    const nextItems = [...this.items, item];
    while (nextItems.length > MAX_VISIBLE_TOASTS) {
      const removed = nextItems.shift();
      if (removed) {
        this.clearTimer(removed.id);
      }
    }
    this.items = nextItems;
    this.scheduleDismiss(id, durationMs);
    this.emit();
    return id;
  };

  pauseToast = (id: string): void => {
    if (!id) {
      return;
    }
    this.clearTimer(id);
  };

  resumeToast = (id: string, durationMs = DEFAULT_TOAST_DURATION_MS): void => {
    if (!id || !this.items.some((item) => item.id === id)) {
      return;
    }
    this.scheduleDismiss(id, durationMs);
  };

  dismissToast = (id: string): void => {
    if (!id) {
      return;
    }
    this.clearTimer(id);
    const nextItems = this.items.filter((item) => item.id !== id);
    if (nextItems.length === this.items.length) {
      return;
    }
    this.items = nextItems;
    this.emit();
  };

  clearAll = (): void => {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    if (this.items.length === 0) {
      return;
    }
    this.items = [];
    this.emit();
  };

  private scheduleDismiss(id: string, durationMs: number): void {
    this.clearTimer(id);
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      this.timers.delete(id);
      this.dismissToast(id);
    }, durationMs);
    this.timers.set(id, timer);
  }

  private clearTimer(id: string): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const toastStore = new ToastStore();

export function showToast(
  message: string,
  options?: number | ShowToastOptions,
): string {
  return toastStore.showToast(message, options);
}

export function dismissToast(id: string): void {
  toastStore.dismissToast(id);
}

export function pauseToast(id: string): void {
  toastStore.pauseToast(id);
}

export function resumeToast(id: string, durationMs = DEFAULT_TOAST_DURATION_MS): void {
  toastStore.resumeToast(id, durationMs);
}

export function useToastStore(): ToastItem[] {
  return useSyncExternalStore(
    toastStore.subscribe,
    toastStore.getSnapshot,
    toastStore.getSnapshot,
  );
}
