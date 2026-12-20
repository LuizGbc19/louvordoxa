const CACHE_NAME = "doxa-pwa-v6.7.0";
const ASSETS = [
  "./",
  "./index.html",
  "./telao.html",
  "./obs.html",
  "./Logo.png",
  "./manifest.json",
  "./css/theme.css",
  "./js/core.js",
  "./js/vs-live.js",
  "./js/gdrum-pro.js",
  "./js/pdf-doxa.js",
  "./js/palco.js",
  "./js/ensaio.js",
  "./js/celula.js",
  "./js/auditoria.js",
  "./js/paineis.js",
  "./js/biblia.js",
  "./js/fundos.js",
  "./js/leiame.js"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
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
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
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
