const CACHE_NAME = "soundvault-app-shell-v3";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/soundvault.svg",
];

function isDevModulePath(pathname) {
  return (
    pathname.startsWith("/@vite/")
    || pathname.startsWith("/@fs/")
    || pathname.startsWith("/@id/")
    || pathname.startsWith("/@react-refresh")
    || pathname.startsWith("/src/")
    || pathname.startsWith("/node_modules/")
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      const response = await fetch("/");
      if (!response.ok) {
        throw new Error("The app shell could not be fetched for caching.");
      }
      const shellDocument = await response.text();
      const assetPaths = Array.from(
        shellDocument.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g),
        (match) => match[1],
      ).filter((path) => (
        path.startsWith("/")
        && !path.startsWith("/api/")
        && !isDevModulePath(path)
      ));
      await Promise.all(assetPaths.map((path) => cache.add(path)));
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key.startsWith("soundvault-app-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET"
    || url.origin !== self.location.origin
    || request.headers.has("range")
    || url.pathname.startsWith("/api/")
    || isDevModulePath(url.pathname)
    || request.destination === "audio"
    || request.destination === "video"
    || request.headers.get("accept")?.includes("audio/")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
        }
        return response;
      }).catch(async () => {
        const cachedShell = await caches.match("/index.html");
        if (!cachedShell) {
          throw new Error("The app shell is not available offline.");
        }
        return cachedShell;
      }),
    );
    return;
  }

  if (
    request.destination === "script"
    || request.destination === "style"
    || request.destination === "font"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(request).then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});
