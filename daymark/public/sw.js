/* Daymark only caches its own static app files and an explicitly enabled
   offline home page. Account, feed, and API responses never enter the cache. */
const useOffline = new URL(self.location.href).searchParams.get("offline") === "1";
const ASSETS = "daymark-assets-v2";
const SHELL = "daymark-offline-v2";
const relative = (href) => new URL(href, self.location.origin);
const staticPath = (path) =>
  /^\/_next\/.*\.(css|js|woff2)$/.test(path) ||
  /^\/(?:icon-\d+\.png|(?:alpine|moonlight)\.webp|(?:dm-sans|newsreader)\.woff2|favicon\.svg|manifest\.webmanifest)$/.test(
    path,
  );
const saveAsset = async (store, src) => {
  const url = relative(src);
  if (url.origin !== self.location.origin || !staticPath(url.pathname)) return;
  const res = await fetch(url, { credentials: "same-origin" });
  if (res.ok && !res.redirected && !res.headers.get("Content-Type")?.startsWith("text/html"))
    await store.put(url, res);
};
self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("daymark-") && k !== ASSETS && k !== SHELL) await caches.delete(k);
      if (!useOffline) await caches.delete(SHELL);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (e) => {
  const m = e.data || {};
  if (m.type === "clear") {
    e.waitUntil(caches.delete(SHELL).then(() => e.ports[0]?.postMessage({ ok: true })));
    return;
  }
  if (!useOffline || m.type !== "warm") return;
  e.waitUntil(
    (async () => {
      try {
        const store = await caches.open(ASSETS);
        await Promise.allSettled(
          [
            ...new Set([
              "/favicon.svg",
              "/icon-192.png",
              "/alpine.webp",
              "/moonlight.webp",
              "/dm-sans.woff2",
              "/newsreader.woff2",
              ...m.files.slice(0, 140),
            ]),
          ].map((f) => saveAsset(store, f)),
        );
        if (m.offline) {
          const html = await fetch("/", {
            cache: "no-store",
            credentials: "same-origin",
            headers: { accept: "text/html" },
          });
          if (
            !html.ok ||
            html.redirected ||
            !html.headers.get("Content-Type")?.includes("text/html")
          )
            throw Error();
          const text = await html.clone().text();
          if (!text.includes("Daymark")) throw Error();
          const page = await caches.open(SHELL);
          await page.put("/", html);
        } else await caches.delete(SHELL);
        e.ports[0]?.postMessage({ ok: true });
      } catch {
        e.ports[0]?.postMessage({ ok: false });
      }
    })(),
  );
});
self.addEventListener("fetch", (e) => {
  // Keep normal browser navigation and sign-in intact in online-only mode.
  if (!useOffline) return;
  const req = e.request,
    url = new URL(req.url);
  if (url.origin !== self.location.origin || req.method !== "GET") return;
  if (url.pathname === "/" && req.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (
            res.redirected ||
            res.type === "opaqueredirect" ||
            res.status === 401 ||
            res.status === 403
          )
            await caches.delete(SHELL);
          return res;
        } catch {
          const html = await (await caches.open(SHELL)).match("/");
          return (
            html ||
            new Response(
              '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daymark</title><main style="margin:20vh auto;max-width:360px;padding:24px;font:17px system-ui;color:#164b40"><h1>Daymark</h1><p>Connect to the internet to open this planner. You can turn on offline access in Settings.</p><a style="color:inherit" href="/">Try again</a></main>',
              { status: 503, headers: { "Content-Type": "text/html;charset=utf-8" } },
            )
          );
        }
      })(),
    );
    return;
  }
  if (url.pathname === "/signout-with-chatgpt") e.waitUntil(caches.delete(SHELL));
  if (!staticPath(url.pathname)) return;
  e.respondWith(
    (async () => {
      const store = await caches.open(ASSETS);
      const hit = await store.match(req);
      if (hit && url.pathname.startsWith("/_next/")) return hit;
      try {
        const response = await fetch(req);
        if (
          response.ok &&
          !response.redirected &&
          !response.headers.get("Content-Type")?.includes("text/html")
        )
          await store.put(req, response.clone());
        return response;
      } catch {
        return hit || Response.error();
      }
    })(),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = relative(e.notification.data?.link || "/");
  if (url.origin !== self.location.origin || url.pathname !== "/") return;
  e.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = tabs.find((t) => relative(t.url).origin === url.origin);
      if (existing) {
        await existing.focus();
        existing.postMessage({ type: "navigate", query: url.search });
        return;
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});
