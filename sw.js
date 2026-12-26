const CACHE_VERSION = "uw-v15";
const STATIC_CACHE = "uw-static-" + CACHE_VERSION;
const DYNAMIC_CACHE = "uw-dynamic-" + CACHE_VERSION;
const CORE_FILES = ["./", "./index.html", "./manifest.json", "./app.js", "./icon-192.png", "./icon-512.png"];


self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(STATIC_CACHE).then(async (c) => {
      for (const f of CORE_FILES) {
        try { await c.add(f); } catch {}
      }
    }).then(() => self.skipWaiting())
  );
});


self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("uw-") && k !== STATIC_CACHE && k !== DYNAMIC_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});


// Network first, so a new upload shows at once; the cache is only for offline use
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.status === 200) { const copy = res.clone(); caches.open(DYNAMIC_CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(async () => (await caches.match(req)) || (await caches.match("./index.html")))
  );
});


self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});
