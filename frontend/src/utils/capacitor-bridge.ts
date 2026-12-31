import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

import { getOpenModalCount, hasOpenPopover } from "./modal-manager";

let initialized = false;

export function isNativeMobileApp(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Inicializa la integración nativa con Capacitor (Android e iOS).
 * En web estándar no realiza ninguna operación.
 */
export function initNativeBridge(): void {
  if (initialized || !isNativeMobileApp()) {
    return;
  }
  initialized = true;

  if (typeof document !== "undefined") {
    document.documentElement.classList.add("is-native-app");
    document.documentElement.dataset.platform = Capacitor.getPlatform();
  }

  void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  if (Capacitor.getPlatform() === "android") {
    void StatusBar.setBackgroundColor({ color: "#0c0d10" }).catch(() => undefined);
  }
  void SplashScreen.hide().catch(() => undefined);

  void CapacitorApp.addListener("backButton", ({ canGoBack }) => {
    if ((hasOpenPopover() || getOpenModalCount() > 0) && typeof window !== "undefined") {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    if (canGoBack && typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    void CapacitorApp.minimizeApp().catch(() => {
      void CapacitorApp.exitApp().catch(() => undefined);
    });
  }).catch(() => undefined);
}
