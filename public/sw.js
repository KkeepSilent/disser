self.addEventListener("install", event => {
  event.waitUntil(caches.open("trademind-public-v1").then(cache => cache.addAll(["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"])));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("trademind-public-") && key !== "trademind-public-v1").map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  if (event.request.mode === "navigate" && event.request.method === "GET") event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
});
