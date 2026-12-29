const CACHE = "journal-pro-shell-v2";
const PRECACHE = [
  "/",
  "/manifest.webmanifest",
  "/fonts/gelasio-latin.woff2",
  "/fonts/gelasio-latin-ext.woff2",
  "/fonts/ubuntu-mono-latin.woff2",
  "/fonts/ubuntu-mono-latin-ext.woff2",
  "/fonts/ubuntu-mono-700-latin.woff2",
  "/fonts/ubuntu-mono-700-latin-ext.woff2",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && url.origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("/"))),
  );
});
