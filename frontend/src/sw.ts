// up in the air: service worker. Keeps the app shell (page, styles, script,
// icons) so the installed app always opens, even with no connection. Pages
// and assets are network-first, so a rebuilt image shows up on the next open
// with no version to bump. /api/ is never cached: plane data is always live.
//
// Served at <app root>/sw.js (see app.py), so its scope is the whole app,
// whatever path the proxy mounts it under.

// The webworker lib clashes with the DOM lib main.ts needs, so declare just
// the parts used here.
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  request: Request;
  respondWith(r: Response | Promise<Response>): void;
}
interface SWGlobal {
  registration: { scope: string };
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", fn: (e: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", fn: (e: FetchEvent) => void): void;
}
const sw = self as unknown as SWGlobal;

const CACHE = "up-in-the-air-shell-v1";
const SHELL = [
  "./",
  "static/ds/fonts.css",
  "static/ds/colors.css",
  "static/ds/typography.css",
  "static/ds/spacing.css",
  "static/ds/base.css",
  "static/style.css",
  "static/app.js",
  "static/icons/icon-192.png",
  "static/icons/apple-touch-icon.png",
];
const scoped = (path: string): string => new URL(path, sw.registration.scope).href;

sw.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL.map(scoped)))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.href.startsWith(sw.registration.scope)) return;
  if (url.href.startsWith(scoped("api/"))) return; // live data: straight to the network

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        // The page is stored under "./" whatever ?nm= it was opened with.
        if (res.ok) await cache.put(req.mode === "navigate" ? scoped("./") : req, res.clone());
        return res;
      } catch (err) {
        const hit =
          req.mode === "navigate"
            ? await cache.match(scoped("./"))
            : await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        throw err;
      }
    })(),
  );
});

export {};
