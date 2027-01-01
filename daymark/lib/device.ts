// The default worker only handles notifications. A separate registration URL
// enables the offline navigation handler on this trusted device.
async function activate(offline: boolean) {
  const src = new URL(offline ? "/sw.js?offline=1" : "/sw.js", location.origin).href;
  const reg = await navigator.serviceWorker.register(src, { scope: "/", updateViaCache: "none" });
  const target = [reg.installing, reg.waiting, reg.active].find(
    (worker) => worker?.scriptURL === src,
  );
  if (!target) throw Error("Daymark worker unavailable");
  if (target.state !== "activated") {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => finish(false), 12000);
      const check = () => {
        if (target.state === "activated") finish(true);
        if (target.state === "redundant") finish(false);
      };
      function finish(ok: boolean) {
        target!.removeEventListener("statechange", check);
        clearTimeout(timeout);
        if (ok) resolve();
        else reject(Error("Worker did not start"));
      }
      target.addEventListener("statechange", check);
      check();
    });
  }
  return target;
}

export async function warmOffline(enabled: boolean, clear = false) {
  if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return false;
  try {
    if (clear && "caches" in window) {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith("daymark-offline-"))
          .map((k) => caches.delete(k)),
      );
    }
    const sw = await activate(enabled);
    if (!enabled) return true;
    const files = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((href) => {
        try {
          const u = new URL(href);
          return (
            u.origin === location.origin &&
            u.pathname.startsWith("/_next/") &&
            /\.(css|js|woff2)$/.test(u.pathname)
          );
        } catch {
          return false;
        }
      });
    return await new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      const t = setTimeout(() => resolve(false), 15000);
      channel.port1.onmessage = (e) => {
        clearTimeout(t);
        resolve(e.data?.ok === true);
      };
      sw.postMessage({ type: "warm", files, offline: true }, [channel.port2]);
    });
  } catch {
    return false;
  }
}
