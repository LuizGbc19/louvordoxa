const CACHE_NAME = "doxa-pwa-v7.0.8";
const ASSETS = [
  "./",
  "./index.html",
  "./telao.html",
  "./tv.html",
  "./obs.html",
  "./manifest.json",
  "./css/theme.css",
  "./js/core.js",
  "./js/vs-live.js",
  "./js/medley-pro.js",
  "./js/ministerio.js",
  "./js/gdrum-pro.js",
  "./js/pdf-doxa.js",
  "./js/palco.js",
  "./js/chartbuilder.js",
  "./js/ensaio.js",
  "./js/celula.js",
  "./js/auditoria.js",
  "./js/paineis.js",
  "./js/biblia.js",
  "./js/fundos.js"
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(ASSETS.map((u) => cache.add(u)))
    )
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Nunca intercepta requisições externas (Google Apps Script, ntfy.sh, CDNs)
  if (new URL(e.request.url).origin !== self.location.origin) return;

  if (e.request.url.includes("data/pt_nbv.json")) {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
