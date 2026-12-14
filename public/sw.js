// NafasLari UNDIP service worker: offline app shell, route data and map tiles.
const VERSION = "nafaslari-v1";
const SHELL = `${VERSION}-shell`;
const TILES = `${VERSION}-tiles`;
const MAX_TILES = 600;
const PRECACHE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon.svg"];
const TILE_HOSTS = /^tile\.openstreetmap\.org$/;
const FONT_HOSTS = /^fonts\.(googleapis|gstatic)\.com$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function put(cacheName, req, res) {
  if (res.ok) await (await caches.open(cacheName)).put(req, res.clone());
  return res;
}

// Pages and RSC payloads carry the route data: network first so new surveys show up, cache when offline.
async function networkFirst(req) {
  try {
    return await put(SHELL, req, await fetch(req));
  } catch {
    const hit = (await caches.match(req)) ?? (req.mode === "navigate" ? await caches.match("/") : undefined);
    return hit ?? Response.error();
  }
}

async function cacheFirst(cacheName, req) {
  const hit = await caches.match(req);
  return hit ?? put(cacheName, req, await fetch(req));
}

// Tiles: serve the cached copy at once and refresh it in the background.
async function staleWhileRevalidate(req, event) {
  const hit = await caches.match(req);
  const refresh = fetch(req)
    .then((res) => put(TILES, req, res))
    .then((res) => trim(TILES, MAX_TILES).then(() => res));
  if (hit) {
    event.waitUntil(refresh.catch(() => {}));
    return hit;
  }
  return refresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
      event.respondWith(cacheFirst(SHELL, req));
    } else if (url.pathname !== "/sw.js") {
      event.respondWith(networkFirst(req));
    }
  } else if (TILE_HOSTS.test(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req, event));
  } else if (FONT_HOSTS.test(url.hostname)) {
    event.respondWith(cacheFirst(SHELL, req));
  }
});
