// Shipped only to the distinct, loopback-only emulator test build.
import { initializeApp } from "firebase/app";
import {
  initializeAuth,
  inMemoryPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  GoogleAuthProvider,
  signInWithCredential,
  reauthenticateWithCredential,
} from "firebase/auth";
import {
  initializeFirestore,
  memoryLocalCache,
  connectFirestoreEmulator,
  setLogLevel,
} from "firebase/firestore";

import { beginRedirect, finishRedirect, hasRedirect } from "../src/redirect.mjs";

let instance;
export function runtime() {
  const native = location.protocol === "daymark:" && location.host === "planner";
  if (!native && location.origin !== "http://127.0.0.1:18082") throw Error("setup");
  if (instance) return instance;
  const app = initializeApp({
    projectId: "demo-daymark-sync",
    apiKey: "demo-no-real-key",
    authDomain: "localhost",
  });
  const returning = !native && hasRedirect();
  const auth = initializeAuth(app, {
    persistence: returning ? browserSessionPersistence : inMemoryPersistence,
  });
  connectAuthEmulator(auth, "http://127.0.0.1:19099", { disableWarnings: true });
  const db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
  });
  connectFirestoreEmulator(db, "127.0.0.1", 18081);
  setLogLevel("silent");
  const fake = () => {
    const name = sessionStorage.getItem("demo-person") || "example";
    const email = name === "workspace" ? "work@example.org" : name + "@gmail.com";
    return GoogleAuthProvider.credential(
      JSON.stringify({
        sub: "example-" + name,
        email,
        email_verified: true,
        name: "Test person",
      }),
    );
  };
  const popup = (callback) => {
    if (!native && sessionStorage.getItem("demo-blocked"))
      throw Object.assign(Error("popup"), { code: "auth/popup-blocked" });
    return callback();
  };
  instance = {
    auth,
    db,
    login: () => popup(() => signInWithCredential(auth, fake())),
    fresh: (user) => popup(() => reauthenticateWithCredential(user, fake())),
    redirect: native
      ? null
      : (verify) =>
          beginRedirect(auth, verify, () => {
            location.reload();
            return new Promise(() => {});
          }),
    returning: returning
      ? () =>
          finishRedirect(auth, async () => {
            await auth.authStateReady();
            return auth.currentUser
              ? reauthenticateWithCredential(auth.currentUser, fake())
              : signInWithCredential(auth, fake());
          })
      : null,
  };
  return instance;
}
