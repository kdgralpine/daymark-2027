import { pagesApp, windowsApp } from "./platform";
import { starter } from "./starter";
import {
  entrySchema,
  put,
  validRecord,
  type Change,
  type Entry,
  type Operation,
  type Person,
  type Version,
} from "./model";
type Pending = { base: Entry | null; value: Entry | null };
type State = {
  cursor: number;
  records: Record<string, Version>;
  pending: Record<string, Pending>;
  initialized: boolean;
};
export type Status =
  | "Opening"
  | "Syncing"
  | "Synced"
  | "On this device"
  | "Offline"
  | "Sign in again"
  | "Storage full"
  | "Retry sync"
  | "Recovered edits";
export type Snapshot = { entries: Entry[]; status: Status; ready: boolean; message: string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const empty = (): State => ({
  cursor: 0,
  records: Object.create(null),
  pending: Object.create(null),
  initialized: false,
});
const mergeFields = (base: Entry | null, local: Entry | null, remote: Entry | null) => {
  if (!base || !local || !remote || remote.kind !== local.kind || remote.kind !== base.kind)
    return local;
  const result: Record<string, unknown> = { ...remote };
  for (const k of new Set([...Object.keys(base), ...Object.keys(local)])) {
    const a = (base as Record<string, unknown>)[k],
      b = (local as Record<string, unknown>)[k],
      c = (remote as Record<string, unknown>)[k];
    if (same(a, b)) continue;
    if (
      ["done", "skip", "days"].includes(k) &&
      Array.isArray(a) &&
      Array.isArray(b) &&
      Array.isArray(c)
    )
      result[k] = [
        ...new Set([
          ...c.filter((v) => !a.includes(v) || b.includes(v)),
          ...b.filter((v) => !a.includes(v)),
        ]),
      ];
    else if (b === undefined) delete result[k];
    else result[k] = b;
  }
  const verified = entrySchema.safeParse(result);
  return verified.success ? verified.data : local;
};
export { mergeFields };
export class PlannerStore {
  protected = false;
  data = empty();
  listeners = new Set<() => void>();
  snapshot: Snapshot = { entries: [], status: "Opening", ready: false, message: "" };
  user: Person;
  storageKey: string;
  live = false;
  syncing = false;
  retry: ReturnType<typeof setTimeout> | null = null;
  tick: ReturnType<typeof setInterval> | null = null;
  constructor(person: Person) {
    this.user = person;
    this.storageKey = "daymark.v3." + (pagesApp ? "github-2027" : (person?.id ?? "local"));
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  get = () => this.snapshot;
  current = (id: string) =>
    this.data.pending[id] ? this.data.pending[id].value : this.data.records[id]?.value || null;
  emit = (status: Status, message = "", changed = true, persist = true) => {
    let entries = this.snapshot.entries;
    if (changed) {
      const ids = new Set([...Object.keys(this.data.records), ...Object.keys(this.data.pending)]);
      entries = [...ids].map(this.current).filter((e): e is Entry => !!e);
      try {
        if (persist) localStorage.setItem(this.storageKey, JSON.stringify(this.data));
      } catch {
        status = "Storage full";
        message = !this.user
          ? "This browser could not save your latest edits. Keep this tab open and download a backup in Settings."
          : "Local storage is unavailable. Keep this tab open until your changes sync or export a backup.";
      }
    }
    this.snapshot = { entries, status, ready: this.data.initialized, message };
    for (const fn of this.listeners) fn();
  };
  // The public web app has one local plan per browser. An event must read
  // the newest value, since another tab may have written after it was queued.
  private readOtherTab = (event: StorageEvent) => {
    if (event.key !== this.storageKey || !this.live || this.user || !pagesApp) return;
    try {
      const newest = localStorage.getItem(this.storageKey);
      if (!newest) return;
      const value = JSON.parse(newest);
      if (!value.initialized || !value.records) return;
      this.data = {
        ...empty(),
        initialized: true,
        records: Object.assign(Object.create(null), value.records),
      };
      this.emit("On this device", "", true, false);
    } catch {
      /* Keep a readable copy while storage is unavailable. */
    }
  };
  start = () => {
    this.live = true;
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (stored) {
        const obj = JSON.parse(stored);
        this.data = {
          ...obj,
          records: Object.assign(Object.create(null), obj.records),
          pending: Object.assign(Object.create(null), obj.pending),
        };
        this.emit(this.user ? "Syncing" : "On this device");
      }
    } catch {
      /* Read the authoritative copy on the next sync. */
    }
    if (!this.user && !this.data.initialized) this.initialize(true);
    if (pagesApp) window.addEventListener("storage", this.readOtherTab);
    if (this.user) {
      void this.sync();
      this.tick = setInterval(() => {
        if (windowsApp || !document.hidden) void this.sync();
      }, 20000);
      if (windowsApp) window.addEventListener("daymark:sync", this.sync);
      window.addEventListener("online", this.sync);
      window.addEventListener("focus", this.sync);
    }
    return () => {
      this.live = false;
      if (this.tick) clearInterval(this.tick);
      if (this.retry) clearTimeout(this.retry);
      if (windowsApp) window.removeEventListener("daymark:sync", this.sync);
      if (pagesApp) window.removeEventListener("storage", this.readOtherTab);
      window.removeEventListener("online", this.sync);
      window.removeEventListener("focus", this.sync);
    };
  };
  initialize = (samples: boolean) => {
    this.data.initialized = true;
    this.apply(
      starter(this.user?.name || "", samples)
        .filter((e) => !this.current(e.id))
        .map(put),
    );
    this.emit(this.user ? "Syncing" : "On this device");
  };
  apply = (ops: Operation[]) => {
    const cleaned = ops.map((op) => {
      const value = op.value && entrySchema.parse(op.value);
      if (
        op.id === "__proto__" ||
        op.id === "prototype" ||
        op.id === "constructor" ||
        (value && (!validRecord(value) || value.id !== op.id))
      )
        throw Error("Invalid planner item");
      return { id: op.id, value };
    });
    for (const { id, value } of cleaned) {
      if (this.user) {
        this.data.pending[id] = { base: this.data.records[id]?.value || null, value };
      } else {
        this.data.records[id] = { seq: 0, value };
      }
    }
    this.emit(this.user ? "Syncing" : "On this device");
    if (this.user) this.schedule();
  };
  private schedule = () => {
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(this.sync, 300);
  };
  private receive = (row: Change, submitted?: Pending, accepted = false) => {
    const { id, value, seq } = row;
    if (seq < (this.data.records[id]?.seq ?? 0)) return;
    const p = this.data.pending[id];
    if (p) {
      if (same(p.value, value) || (submitted === p && accepted)) delete this.data.pending[id];
      else if (!same(p.base, value)) {
        if (
          !p.base &&
          value &&
          !accepted &&
          (p.value?.sample || id === "prefs" || p.value?.kind === "list")
        ) {
          delete this.data.pending[id];
        } else if (!value && p.base && p.value && !accepted) {
          // Do not automatically resurrect a deletion made on another device.
          const copy = { ...p.value, id: crypto.randomUUID() };
          if (copy.kind !== "prefs") this.data.pending[copy.id] = { base: null, value: copy };
          delete this.data.pending[id];
        } else {
          this.data.pending[id] = {
            base: value,
            value: mergeFields(accepted && submitted ? submitted.value : p.base, p.value, value),
          };
        }
      }
    }
    this.data.records[id] = { seq, value };
  };
  private request = async (path: string, changes?: Change[]) => {
    const r = await fetch(path, {
      cache: "no-store",
      signal: AbortSignal.timeout(16000),
      headers: {
        "X-Daymark-Account": this.user!.id,
        ...(changes ? { "Content-Type": "application/json" } : {}),
      },
      ...(changes ? { method: "POST", body: JSON.stringify(changes) } : {}),
    });
    if (r.status === 401 || r.redirected) throw Error("login");
    if (!r.ok) throw Error("sync");
    return (await r.json()) as {
      changes: Change[];
      more: boolean;
      results: (Change & { accepted: boolean })[];
    };
  };
  sync = async () => {
    if (!this.live || !this.user || this.syncing) return;
    this.syncing = true;
    try {
      let dirty = false;
      while (this.live) {
        const page = await this.request("/api/sync?since=" + this.data.cursor);
        for (const row of page.changes as Change[]) {
          this.receive(row);
          this.data.cursor = row.seq;
          dirty = true;
        }
        if (!page.more) break;
      }
      if (!this.live) return;
      if (!this.data.initialized) {
        this.initialize(!Object.keys(this.data.records).length);
        dirty = true;
      }
      let loops = 0;
      while (this.live && Object.keys(this.data.pending).length && loops++ < 150) {
        const batch: Change[] = [];
        const sent: Pending[] = [];
        let bytes = 0;
        for (const id of Object.keys(this.data.pending)) {
          const p = this.data.pending[id];
          bytes += JSON.stringify(p.value).length * 3 + 250;
          if (batch.length && (batch.length >= 40 || bytes > 850000)) break;
          batch.push({ id, value: p.value, seq: this.data.records[id]?.seq || 0 });
          sent.push(p);
        }
        const response = await this.request("/api/sync", batch);
        response.results.forEach((r: Change & { accepted: boolean }, i: number) =>
          this.receive(r, sent[i], r.accepted),
        );
        dirty = true;
      }
      const left = Object.keys(this.data.pending).length;
      if (left) this.schedule();
      if (dirty || this.snapshot.status !== "Synced")
        this.emit(left ? "Syncing" : "Synced", "", dirty);
    } catch (e) {
      if (windowsApp) {
        this.emit(
          "Retry sync",
          "Couldn’t write to the planner database. Daymark will retry. If this continues, export a backup from Settings.",
        );
        return;
      }
      const auth = e instanceof Error && e.message === "login";
      this.emit(
        auth ? "Sign in again" : navigator.onLine ? "Retry sync" : "Offline",
        auth
          ? "Sign in with the same account to resume sync."
          : "Can't reach the planner. Changes stay on this device until the connection returns.",
      );
    } finally {
      this.syncing = false;
    }
  };
}
