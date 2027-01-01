import {
  disableNetwork,
  enableNetwork,
  doc,
  Bytes,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { seal } from "../../daymark/lib/vault.mjs";

function decode(snap) {
  if (!snap.exists()) return null;
  const { version, vault, revision, nonce, sealed } = snap.data();
  return { version, vault, revision, nonce: nonce.toUint8Array(), sealed: sealed.toUint8Array() };
}
function encode(row) {
  return {
    ...row,
    nonce: Bytes.fromUint8Array(row.nonce),
    sealed: Bytes.fromUint8Array(row.sealed),
    changedAt: serverTimestamp(),
  };
}

export function documentFor({ db, auth }, user) {
  const uid = user.uid;
  const ref = doc(db, "plans", uid);
  const active = () => {
    if (auth.currentUser !== user) throw Error("identity");
  };
  return {
    uid,
    async read() {
      active();
      if (!navigator.onLine) throw Error("unavailable");
      await enableNetwork(db);
      // A fresh server transaction does not reuse a watch stream from a
      // previous login. Especially important on shared devices and WebKit.
      const result = await runTransaction(db, async (tx) => {
        active();
        return tx.get(ref);
      });
      active();
      return decode(result);
    },
    listen(next, offline, failed) {
      active();
      let timer;
      const pause = () => void disableNetwork(db).catch(failed);
      const resume = () => void enableNetwork(db).catch(failed);
      window.addEventListener("offline", pause);
      window.addEventListener("online", resume);
      const stop = onSnapshot(
        ref,
        { includeMetadataChanges: true },
        (snap) => {
          if (auth.currentUser !== user || snap.metadata.hasPendingWrites) return;
          clearTimeout(timer);
          if (snap.metadata.fromCache) {
            timer = setTimeout(offline, 3000);
            return;
          }
          try {
            next(decode(snap));
          } catch (error) {
            failed(error);
          }
        },
        (error) => {
          clearTimeout(timer);
          failed(error);
        },
      );
      return () => {
        window.removeEventListener("offline", pause);
        window.removeEventListener("online", resume);
        clearTimeout(timer);
        stop();
      };
    },
    async create(key, vault, entries) {
      const row = await seal(key, uid, vault, 1, entries);
      await runTransaction(db, async (tx) => {
        active();
        if ((await tx.get(ref)).exists()) throw Error("exists");
        active();
        tx.set(ref, encode(row));
      });
      return row;
    },
    async change(vault, build) {
      // Rules validate revision n + 1 on the server. Under contention, a
      // competing commit can land between our read and comparison, producing
      // a rules error before Firestore reports a transaction conflict. Retry
      // only after an authorized server read confirms that exact race.
      for (let attempt = 0; attempt < 4; attempt++) {
        let reading;
        try {
          return await runTransaction(db, async (tx) => {
            active();
            reading = undefined;
            const snapshot = await tx.get(ref);
            const current = decode(snapshot);
            if (!current || current.vault !== vault) throw Error("replaced");
            reading = current.revision;
            const result = await build(current);
            active();
            const value = encode(result.row);
            if (value.vault !== current.vault) {
              if (!result.replaceKey) throw Error("metadata");
              value.keyChangedAt = serverTimestamp();
            } else if (snapshot.data().keyChangedAt) {
              value.keyChangedAt = snapshot.data().keyChangedAt;
            }
            tx.set(ref, value);
            return result;
          });
        } catch (error) {
          if (error.code !== "permission-denied" || !reading) throw error;
          active();
          const latest = await runTransaction(db, async (tx) => decode(await tx.get(ref)));
          if (__DAYMARK_TESTING__)
            console.debug("daymark-qa-race", reading, latest?.revision, error.code);
          active();
          if (!latest || latest.vault !== vault) throw Error("replaced");
          if (latest.revision <= reading) throw error;
        }
      }
      throw Error("busy");
    },
    async remove(vault) {
      await runTransaction(db, async (tx) => {
        active();
        const snap = await tx.get(ref);
        if (snap.exists() && snap.data().vault !== vault) throw Error("replaced");
        active();
        if (snap.exists()) tx.delete(ref);
      });
    },
  };
}
