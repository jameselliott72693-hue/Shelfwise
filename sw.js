const CACHE = "shelfwise-shell-v11";

const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/app.js",
  "./js/calc.js",
  "./js/format.js",
  "./js/storage.js",
  "./js/config.js",
  "./js/gas.js",
  "./js/pool.js",
  "./js/receipt.js",
  "./js/remote.js",
  "./js/ocr.js",
  "./js/pwa.js",
  "./js/input.js",
  "./js/links.js",
  "./js/group.js",
  "./js/ui.js",
  "./js/units.js",
  "./js/snap.js",
  "./js/watch.js",
  "./js/loyalty.js",
  "./js/shop.js",
  "./js/checklist.js",
  "./js/door.js",
  "./js/budget.js",
  "./js/stock.js",
  "./js/meals.js",
  "./data/fees.js",
  "./data/deals.js",
  "./data/meals.js",
  "./data/items.js",
  "./data/more-items.js",
  "./data/prices.js",
  "./data/stores.js",
  "./data/towns.js",
  "./data/gas.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((path) => new Request(path, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (event.request.mode === "navigate") {
    event.respondWith(networkFirst(event.request, "./index.html"));
    return;
  }
  if (keepFresh(url)) {
    event.respondWith(networkFirst(event.request));
    return;
  }
  event.respondWith(staleWhileRevalidate(event, event.request));
});

function keepFresh(url) {
  const path = url.pathname;
  return path.endsWith(".html") || path.includes("/data/");
}

async function networkFirst(request, fallback) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request.url, { cache: "reload", credentials: "same-origin" });
    if (fresh.ok) cache.put(fallback || request, fresh.clone());
    if (fresh.ok || fresh.type === "opaqueredirect") return fresh;
  } catch {
    /* Offline or a blocked reload. Use the last cached copy. */
  }
  const cached = (fallback && await cache.match(fallback)) || await cache.match(request) || await cache.match("./");
  return cached || new Response("Offline", { status: 503 });
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request, { cache: "no-cache", credentials: "same-origin" })
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  const fresh = await refresh;
  if (fresh && (fresh.ok || fresh.type === "opaqueredirect")) return fresh;
  return new Response("Offline", { status: 503 });
}
