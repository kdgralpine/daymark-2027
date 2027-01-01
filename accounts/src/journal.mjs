import { seal, unseal } from "../../daymark/lib/vault.mjs";

// Browser storage contains only encrypted draft envelopes and, with consent,
// a non-exportable CryptoKey. A Google session is still required on each launch.
function openCache() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("daymark-protected-v1", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("unlock");
      req.result.createObjectStore("drafts");
    };
    req.onblocked = req.onerror = () => reject(Error("storage"));
    req.onsuccess = () => resolve(req.result);
  });
}
async function use(name, mode, issue) {
  const db = await openCache();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const req = issue(tx.objectStore(name));
      tx.onabort = tx.onerror = () => reject(Error("storage"));
      tx.oncomplete = () => resolve(req?.result);
    });
  } finally {
    db.close();
  }
}

const prefix = (uid, vault) => JSON.stringify([uid, vault]) + "/";
const range = (start) => IDBKeyRange.bound(start, start + "\uffff");
export const rememberKey = (uid, vault, key) =>
  use("unlock", "readwrite", (s) => s.put(key, prefix(uid, vault)));
export const knownKey = (uid, vault) =>
  use("unlock", "readonly", (s) => s.get(prefix(uid, vault)));
export const forgetKey = (uid, vault) =>
  use("unlock", "readwrite", (s) => s.delete(prefix(uid, vault)));
export async function forgetAccount(uid) {
  const account = JSON.stringify([uid]).slice(0, -1) + ",";
  await Promise.all(
    ["unlock", "drafts"].map((name) => use(name, "readwrite", (s) => s.delete(range(account)))),
  );
}

// Each open tab owns a separate outbox. Do not replay another active tab's edits.
// Recovery is explicit, after signing in and unlocking the same generation.
function claim(id) {
  if (!navigator.locks) throw Error("storage");
  return new Promise((resolve, reject) => {
    navigator.locks
      .request("daymark:" + id, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        return new Promise((release) => resolve(release));
      })
      .catch(reject);
  });
}

export async function startJournal(uid, vault, key) {
  const start = prefix(uid, vault);
  const id = start + crypto.randomUUID();
  const release = await claim(id);
  if (!release) throw Error("storage");
  const orphaned = [];
  let work = Promise.resolve();
  let last = 0;
  let stopped = false;
  try {
    const ids = await use("drafts", "readonly", (s) => s.getAllKeys(range(start)));
    for (const prev of ids) {
      const unlock = await claim(prev);
      if (!unlock) continue;
      try {
        const row = await use("drafts", "readonly", (s) => s.get(prev));
        if (!row) {
          unlock();
          continue;
        }
        if (row.vault !== vault) throw Error("metadata");
        const edits = await unseal(key, uid, row, prev);
        orphaned.push({ id: prev, unlock, edits });
      } catch {
        unlock();
        throw Error("draft");
      }
    }
  } catch (err) {
    release();
    for (const old of orphaned) old.unlock();
    throw err;
  }
  return {
    orphaned,
    save(pending, revision) {
      const n = ++last;
      work = work
        .catch(() => {})
        .then(async () => {
          if (n !== last) return;
          if (!Object.keys(pending).length) {
            await use("drafts", "readwrite", (s) => s.delete(id));
          } else {
            const row = await seal(key, uid, vault, revision, pending, id);
            if (n === last) await use("drafts", "readwrite", (s) => s.put(row, id));
          }
        });
      return work;
    },
    async acknowledge() {
      for (const old of orphaned) {
        await use("drafts", "readwrite", (s) => s.delete(old.id));
        old.unlock();
      }
      orphaned.length = 0;
    },
    async close(discard = false) {
      if (stopped) return;
      stopped = true;
      try {
        await work.catch(() => {});
        if (discard) await use("drafts", "readwrite", (s) => s.delete(id));
      } finally {
        for (const old of orphaned) old.unlock();
        release();
      }
    },
  };
}
