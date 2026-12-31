import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/ibm-plex-sans/latin-ext-400.css";
import "@fontsource/ibm-plex-sans/latin-ext-500.css";
import "@fontsource/ibm-plex-sans/latin-ext-600.css";
import "@fontsource/ibm-plex-sans/latin-ext-700.css";
import "@fontsource/newsreader/latin-500.css";
import "@fontsource/newsreader/latin-600.css";
import "@fontsource/newsreader/latin-700.css";
import "@fontsource/newsreader/latin-ext-500.css";
import "@fontsource/newsreader/latin-ext-600.css";
import "@fontsource/newsreader/latin-ext-700.css";
import App from "./App";
import "./styles.css";
import { getOfflineStore } from "./stores/offlineStore";
import { playerStore } from "./stores/playerStore";
import { initNativeBridge, isNativeMobileApp } from "./utils/capacitor-bridge";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("The application root element is missing.");
}

const renderApp = (): void => {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  initNativeBridge();
};

void Promise.all([
  playerStore.initialize(),
  getOfflineStore().initialize(),
]).then(renderApp).catch((error: unknown) => {
  console.error("Offline state initialization failed.", error);
  renderApp();
});

if (!isNativeMobileApp() && "serviceWorker" in navigator) {
  if (import.meta.env.PROD) {
    void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.error("Service worker registration failed.", error);
    });
  } else {
    // Prevent stale cached Vite dev chunks / duplicate React instances in development.
    void navigator.serviceWorker.getRegistrations().then((registrations) => (
      Promise.all(registrations.map((registration) => registration.unregister()))
    )).catch(() => undefined);
    if (typeof caches !== "undefined") {
      void caches.keys().then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("soundvault-app-shell-"))
          .map((key) => caches.delete(key)),
      )).catch(() => undefined);
    }
  }
}
