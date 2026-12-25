import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import "./styles.css";
import { getOfflineStore } from "./stores/offlineStore";
import { playerStore } from "./stores/playerStore";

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
};

void Promise.all([
  playerStore.initialize(),
  getOfflineStore().initialize(),
]).then(renderApp).catch((error: unknown) => {
  console.error("Offline state initialization failed.", error);
  renderApp();
});

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
    console.error("Service worker registration failed.", error);
  });
}
