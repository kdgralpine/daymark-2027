// Only cache the public app shell under this repository's scope. Never cache
// imports, query strings, API requests, or files stored by another Pages site.
const cachePrefix = "daymark-2027-github-shell-";
const current = cachePrefix + "1c3bb369b7938368";
const base = self.registration.scope;
const precache = ["alpine.webp","moonlight.webp","dm-sans.woff2","newsreader.woff2","dm-sans-license.txt","newsreader-license.txt","favicon.ico","favicon.svg","icon-180.png","icon-192.png","icon-512.png","index.html","planner.js","planner.css","manifest.webmanifest"].map((name) => new URL(name, base).href);
const page = new URL("index.html", base).href;
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(current).then((cache) =>
    cache.addAll(precache.map((url) => new Request(url, {cache:"reload",credentials:"omit"})))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== current) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const r=event.request;
  if (r.method!=="GET" || !r.url.startsWith(base)) return;
  const url = new URL(r.url);
  url.search = ""; url.hash = "";
  const key = url.href===base ? page : url.href;
  if (!precache.includes(key)) return;
  event.respondWith((async () => {
    const hit = await (await caches.open(current)).match(key);
    return hit || fetch(r);
  })());
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = String(event.notification.data?.link || "");
  const query = link.startsWith("/?") ? link.slice(1) : "";
  event.waitUntil((async () => {
    const tabs=await self.clients.matchAll({type:"window"});
    const client=tabs.find((c)=>c.url.startsWith(base));
    if (client) {
      client.postMessage({type:"navigate",query});
      await client.focus();
    } else {
      await self.clients.openWindow(new URL(query,base).href);
    }
  })());
});
