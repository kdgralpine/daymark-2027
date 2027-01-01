"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlannerStore } from "@/lib/sync";
import { sourceName, isItem, remove, type Prefs } from "@/lib/model";
import type { FeedState, View } from "./workspace";
import type { Provider, FeedInfo } from "@/lib/feeds";
import { desktopAlert, isQuiet } from "./engagement";
import { windowsApp } from "@/lib/platform";
import { zoned } from "@/lib/dates";
type ResponseData = {
  content: string;
  lastSuccess: number;
  feeds: FeedInfo[];
  available: boolean;
  desktop: boolean;
  linked: boolean;
  error: string;
};
async function request(owner: string, data?: object) {
  const r = await fetch("/api/feeds", {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    headers: {
      "X-Daymark-Account": owner,
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
  });
  const parsed = (await r.json()) as ResponseData;
  if (!r.ok) throw Error(parsed.error || "Could not reach the calendar service.");
  return parsed;
}
export function useFeeds(
  store: PlannerStore,
  notify: View["notify"],
  prefs: Prefs,
  ready: boolean,
): FeedState {
  const [infos, setInfos] = useState<FeedInfo[]>([]);
  const [busy, setBusy] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [available, setAvailable] = useState(false);
  const [linked, setLinked] = useState(false);
  const [error, setError] = useState<Partial<Record<Provider, string>>>({});
  const pending = useRef(new Set<string>());
  const lastAttempt = useRef<Record<string, number>>({});
  const refresh = useCallback(
    async (provider: Provider, link?: string, quiet = false, desktop?: boolean) => {
      if (pending.current.has(provider)) return false;
      pending.current.add(provider);
      setBusy([...pending.current].join(" "));
      lastAttempt.current[provider] = Date.now();
      setError((e) => ({ ...e, [provider]: "" }));
      try {
        const data = await request(store.user!.id, {
          action: link ? "connect" : "refresh",
          provider,
          link,
          desktop,
        });
        const { parseCalendar, compareImport } = await import("@/lib/import");
        const parsed = await parseCalendar(data.content, provider, prefs, true);
        const t = Date.now();
        const report = compareImport(
          parsed,
          provider,
          store.get().entries,
          true,
          t,
          zoned(new Date(t), prefs.zone).date,
        );
        if (report.ops.length) {
          store.apply(report.ops);
          const summary = sourceName[provider] + " · " + report.summary;
          notify({ message: summary, expire: 9000 });
          try {
            const opts = JSON.parse(localStorage.getItem(store.storageKey + ".device") || "null");
            if (opts?.enabled && !isQuiet(zoned(new Date(), prefs.zone).time, opts))
              void desktopAlert(
                sourceName[provider] + " updated",
                report.summary,
                provider,
                "/?view=Inbox",
              );
          } catch {}
        } else if (!quiet)
          notify(
            link ? "Calendar connected. No new 2027 entries." : "Your calendar is up to date.",
          );
        if (parsed.skipped)
          setError((e) => ({
            ...e,
            [provider]: parsed.skipped + " items could not be read. Existing entries were kept.",
          }));
        setInfos((old) => [
          ...old.filter((f) => f.provider !== provider),
          { provider, lastSuccess: data.lastSuccess, desktop: data.desktop },
        ]);
        return true;
      } catch (e) {
        const message =
          e instanceof Error && e.name === "Error"
            ? e.message
            : "Calendar unavailable. Check your connection or try again.";
        setError((old) => ({ ...old, [provider]: message }));
        if (!link && !quiet) notify(message);
        return false;
      } finally {
        pending.current.delete(provider);
        setBusy([...pending.current].join(" "));
      }
    },
    [store, prefs, notify],
  );
  const setDesktopRefresh = useCallback(
    async (provider: Provider, desktop: boolean) => {
      if (pending.current.has(provider)) return false;
      pending.current.add(provider);
      setBusy([...pending.current].join(" "));
      setError((old) => ({ ...old, [provider]: "" }));
      try {
        const r = await request(store.user!.id, {
          provider,
          action: "desktop",
          desktop,
        });
        setInfos((old) =>
          old.map((f) => (f.provider === provider ? { ...f, desktop: r.desktop } : f)),
        );
        notify(desktop ? "Daymark Link will check this calendar." : "Desktop refresh turned off.");
        return true;
      } catch (e) {
        setError((old) => ({
          ...old,
          [provider]: e instanceof Error ? e.message : "Could not save the calendar setting.",
        }));
        return false;
      } finally {
        pending.current.delete(provider);
        setBusy([...pending.current].join(" "));
      }
    },
    [store, notify],
  );
  const disconnect = useCallback(
    async (provider: Provider, clear: boolean) => {
      if (pending.current.has(provider)) return false;
      pending.current.add(provider);
      setBusy([...pending.current].join(" "));
      try {
        await request(store.user!.id, { provider, action: "disconnect" });
        if (clear) {
          const ops = store
            .get()
            .entries.filter(isItem)
            .filter((e) => e.source === provider && e.imported?.startsWith("live-"))
            .map((e) => remove(e.id));
          if (ops.length) store.apply(ops);
        }
        setInfos((x) => x.filter((i) => i.provider !== provider));
        setError((e) => ({ ...e, [provider]: "" }));
        notify("Calendar disconnected");
        return true;
      } catch {
        setError((old) => ({
          ...old,
          [provider]: "Couldn’t disconnect. Check your connection.",
        }));
        return false;
      } finally {
        pending.current.delete(provider);
        setBusy([...pending.current].join(" "));
      }
    },
    [store, notify],
  );
  useEffect(() => {
    if (!ready) return;
    if (!store.user) {
      setLoaded(true);
      return;
    }
    let live = true;
    async function check() {
      if ((!windowsApp && document.hidden) || pending.current.size) return;
      try {
        const r = await request(store.user!.id);
        if (!live) return;
        setInfos(r.feeds);
        setAvailable(r.available);
        setLinked(!!r.linked);
        for (const f of r.feeds)
          if (
            !f.refreshing &&
            Date.now() - Math.max(lastAttempt.current[f.provider] || 0, f.lastSuccess) >
              15 * 60000 &&
            live
          )
            await refresh(f.provider, undefined, true);
      } catch {
        if (live)
          setError((e) => ({
            ...e,
            canvas: "Couldn’t check feed status. Retry when connected.",
            teams: "Couldn’t check feed status. Retry when connected.",
            w2w: "Couldn’t check feed status. Retry when connected.",
          }));
      } finally {
        if (live) setLoaded(true);
      }
    }
    void check();
    const t = setInterval(check, 60000);
    window.addEventListener("focus", check);
    window.addEventListener("daymark:desktop", check);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener("focus", check);
      window.removeEventListener("daymark:desktop", check);
    };
  }, [ready, store, refresh]);
  return {
    infos,
    busy,
    error,
    loaded,
    available,
    linked,
    setDesktopRefresh,
    refresh,
    disconnect,
  };
}
