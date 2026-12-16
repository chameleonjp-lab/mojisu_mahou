// Cache only this game's versioned shell; leave API requests and other games alone.
const appIntegrity = "sha256-qSsqRwLTwZHUIg8aqyfvxuK4VrP+y0nApvKiUlJWMT4=";
const entryIntegrity = "sha256-kOt+dFvaFEk1sBs2Ar0zYTXSpms2SYI4zpeujGIrONA=";
const root = new URL("./", self.location.href),
  prefix = "mojisu-mahou:" + root.pathname + ":",
  cacheName = prefix + "20261215.1-mojisu-visible-start-b10001aa-sri" + ":" + appIntegrity + ":" + entryIntegrity;
const appURL = new URL("js/app.js", root).href;
const entryURLs = new Set(["", "index.html"].map((p) => new URL(p, root).href));
const integrityFor = (url) => url === appURL ? appIntegrity : entryURLs.has(url) ? entryIntegrity : "";
const shellRequest = (url) =>
  new Request(url, { cache: "reload", integrity: integrityFor(url) });
const files = [
  "",
  "index.html",
  "style.css",
  "js/app.js",
  "js/result-share.js",
  "js/honors.js",
  "js/tutorial.js",
  "js/tutorial-text.js",
  "js/help-text.js",
  "js/i18n.js",
  "js/meanings.js",
  "js/lab.js",
  "js/receipt-batch.js",
  "js/receipt-backup.js",
  "js/battle.mjs",
  "js/world.js",
  "js/battle-labels.js",
  "js/patterns.mjs",
  "js/score.js",
  "js/effects.js",
  "js/figures.js",
  "vendor/three.module.min.js",
  "js/tower.js",
  "js/menu-stage.js",
  "js/dance.js",
  "assets/incantation.woff",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(files.map((p) => shellRequest(new URL(p, root).href)))),
  ),
);
// Do not force activation or remove older caches while introducing this version.
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
const assets = new Set(files.map((p) => new URL(p, root).href));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  url.hash = "";
  if (!assets.has(url.href)) return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(
        async (cache) =>
          (await cache.match(url.href)) ||
          fetch(integrityFor(url.href) ? shellRequest(url.href) : event.request),
      ),
  );
});
