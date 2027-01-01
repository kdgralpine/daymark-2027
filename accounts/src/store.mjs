import { PlannerStore } from "../../daymark/lib/sync";
import { seal } from "../../daymark/lib/vault.mjs";
import { collect, readPlan, mergePlan, afterCommit } from "./records.mjs";

const copy = (obj) => Object.assign(Object.create(null), obj);
const any = (pending) => Object.keys(pending).length > 0;

export function protectedStore({ remote, key, row, records, journal, invalid, restore }) {
  const store = new PlannerStore(null);
  store.protected = true;
  store.storageKey = "daymark.locked." + crypto.randomUUID();
  const { uid } = remote;
  const { vault } = row;
  let revision = row.revision;
  let newest = null;
  let writing = null;
  let unlisten = null;
  let retry = null;
  let paused = false;
  let closed = false;
  let draftOk = !!journal;
  let recovering = false;
  let failures = 0;
  const alive = () => !closed && store.live;
  const ensureLive = () => {
    if (!alive()) throw Error("stopped");
  };
  const render = store.emit;
  store.emit = (status, message = "", changed = true) => render(status, message, changed, false);
  const updateRecords = () => {
    const view = Object.create(null);
    for (const [id, value] of Object.entries(records)) view[id] = { seq: revision, value };
    store.data.records = view;
    store.data.cursor = revision;
    store.data.initialized = true;
  };
  const pending = () => any(store.data.pending);
  store.hasDraft = pending;
  const issue = () =>
    draftOk
      ? "Reconnect to finish syncing. Unsynced edits are encrypted on this device."
      : "Keep this window open until your edits sync or download a private backup in Settings.";
  const offline = () => {
    if (alive())
      store.emit(
        "Offline",
        pending() ? issue() : "Waiting for a connection to check for changes.",
        false,
      );
  };
  const persist = () => {
    if (!journal || closed) return;
    draftOk = false;
    const edits = store.data.pending;
    void journal.save(copy(edits), revision).then(
      () => {
        if (alive() && store.data.pending === edits) {
          draftOk = true;
          if (pending() && store.snapshot.status === "Offline") offline();
        }
      },
      () => {
        if (alive() && pending()) store.emit("Storage full", issue(), false);
      },
    );
  };
  const queue = (delay = 300) => {
    if (closed || paused) return;
    clearTimeout(retry);
    retry = setTimeout(store.sync, delay);
  };
  const fail = (error) => {
    if (!alive()) return;
    if (__DAYMARK_TESTING__)
      console.debug("daymark-qa-failure", error.code || error.message?.slice(0, 20), revision);
    if (
      ["replaced", "identity"].includes(error.message) ||
      ["permission-denied", "unauthenticated"].includes(error.code)
    ) {
      paused = true;
      invalid(error.message === "replaced" ? "replaced" : "session-ended");
      return;
    }
    if (["metadata", "unlock", "record"].includes(error.message)) {
      paused = true;
      store.emit(
        "Retry sync",
        "Daymark could not verify the latest version. Sync is paused. Export your current plan before reopening it.",
      );
      return;
    }
    if (error.message === "too-large") {
      store.emit(
        "Storage full",
        "Your plan is above the encrypted size limit. Download a backup, then trim large notes or unneeded imports.",
      );
      return;
    }
    if (!navigator.onLine) offline();
    else
      store.emit(
        "Retry sync",
        "Sync interrupted. " + (pending() ? issue() : "Daymark will try again."),
        false,
      );
    queue(Math.min(60000, 1500 * 2 ** Math.min(++failures, 6)));
  };
  const listen = () => {
    if (unlisten || !alive()) return;
    unlisten = remote.listen(
      (next) => {
        if (!alive() || paused) return;
        if (!next || next.vault !== vault) {
          fail(Error("replaced"));
          return;
        }
        if (next.revision > revision && (!newest || next.revision > newest.revision))
          newest = next;
        if (!writing && !pending()) {
          if (newest) queue(0);
          else if (store.snapshot.status === "Offline") store.emit("Synced", "", false);
        }
      },
      offline,
      (err) => {
        unlisten = null;
        fail(err);
      },
    );
  };
  const run = async () => {
    if (!alive() || paused) return;
    if (!navigator.onLine) {
      offline();
      return;
    }
    listen();
    let recovered = false;
    if (pending()) {
      store.emit("Syncing", "", false);
      const sent = store.data.pending;
      const committed = await remote.change(vault, async (current) => {
        ensureLive();
        if (current.revision < revision) throw Error("metadata");
        const source = await readPlan(key, uid, current);
        const result = mergePlan(source, sent);
        const row = await seal(
          key,
          uid,
          vault,
          current.revision + 1,
          Object.values(result.records),
        );
        ensureLive();
        return { ...result, row };
      });
      ensureLive();
      store.data.pending = afterCommit(store.data.pending, sent, committed);
      revision = committed.row.revision;
      records = committed.records;
      recovered = committed.recovered;
      updateRecords();
      persist();
      if (recovering) {
        recovering = false;
        await journal.acknowledge();
        ensureLive();
      }
    }
    while (newest && !pending()) {
      const next = newest;
      newest = null;
      if (next.revision <= revision) continue;
      const incoming = await readPlan(key, uid, next);
      ensureLive();
      if (pending()) {
        newest = newest || next;
        break;
      }
      records = incoming;
      revision = next.revision;
      updateRecords();
    }
    failures = 0;
    const result = pending() ? "Syncing" : recovered ? "Recovered edits" : "Synced";
    store.emit(
      result,
      recovered
        ? "Two devices changed the same item. A separate copy keeps the other edit available."
        : "",
    );
    if (pending()) queue();
  };
  store.apply = (ops) => {
    if (!alive() || paused) throw Error("stopped");
    store.data.pending = collect(store.data.pending, records, ops);
    persist();
    if (navigator.onLine) store.emit("Syncing");
    else store.emit("Offline", issue());
    queue();
  };
  store.sync = () => {
    if (writing) return writing;
    if (!alive() || paused) return Promise.resolve();
    clearTimeout(retry);
    writing = run()
      .catch(fail)
      .finally(() => {
        writing = null;
        if (alive() && !paused && !pending() && newest && navigator.onLine) queue(0);
      });
    return writing;
  };
  const beforeExit = (event) => {
    if (!pending()) return;
    event.preventDefault();
    event.returnValue = true;
  };
  const onVisible = () => {
    if (document.hidden && pending()) void store.sync();
    if (!document.hidden && navigator.onLine && (pending() || !unlisten)) void store.sync();
  };
  const detach = () => {
    store.live = false;
    clearTimeout(retry);
    unlisten?.();
    unlisten = null;
    window.removeEventListener("online", store.sync);
    window.removeEventListener("offline", offline);
    window.removeEventListener("beforeunload", beforeExit);
    document.removeEventListener("visibilitychange", onVisible);
  };
  store.close = async (discard = false) => {
    closed = true;
    detach();
    store.data.records = Object.create(null);
    store.data.pending = Object.create(null);
    store.snapshot = { entries: [], status: "Opening", message: "", ready: false };
    records = Object.create(null);
    await journal?.close(discard);
  };
  store.start = () => {
    if (closed) return () => {};
    store.live = true;
    listen();
    window.addEventListener("online", store.sync);
    window.addEventListener("offline", offline);
    window.addEventListener("beforeunload", beforeExit);
    document.addEventListener("visibilitychange", onVisible);
    if (pending()) {
      persist();
      queue();
    }
    return detach;
  };
  if (restore && journal?.orphaned.length) {
    let merged = records;
    for (const old of journal.orphaned) merged = mergePlan(merged, old.edits).records;
    const ids = new Set([...Object.keys(records), ...Object.keys(merged)]);
    store.data.pending = collect(
      Object.create(null),
      records,
      Array.from(ids)
        .filter((id) => JSON.stringify(records[id]) !== JSON.stringify(merged[id]))
        .map((id) => ({ id, value: merged[id] || null })),
    );
    recovering = pending();
    if (!recovering) void journal.acknowledge().catch(() => {});
  }
  updateRecords();
  store.emit(pending() ? "Syncing" : "Synced");
  return store;
}
