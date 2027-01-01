import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { initializeFirestore, memoryLocalCache, setLogLevel } from "firebase/firestore";
import { windowsApp } from "../../daymark/lib/platform";
import { beginRedirect, finishRedirect, hasRedirect } from "./redirect.mjs";

const config = __DAYMARK_FIREBASE__;
let instance;
const google = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
};
async function desktop() {
  const idToken = await window.daymarkLogin?.google();
  if (!idToken) throw Error("auth/popup-closed-by-user");
  if (idToken === "browser-required") throw Error("browser-required");
  if (idToken === "unavailable") throw Error("desktop-unavailable");
  return GoogleAuthProvider.credential(idToken);
}
export function runtime() {
  if (instance) return instance;
  if (
    !config ||
    !crypto.subtle ||
    !window.isSecureContext ||
    (!windowsApp && location.origin !== "https://" + config.authDomain) ||
    (windowsApp && (location.protocol !== "daymark:" || location.host !== "planner"))
  )
    throw Error("setup");
  setLogLevel("silent");
  // Mobile/Safari popup resolvers contact Google as soon as Auth starts.
  // Keep guest sessions free of provider traffic until a sign-in is requested.
  const returning = !windowsApp && hasRedirect();
  let app, auth, db;
  const session = () => {
    if (auth) return auth;
    app ??= initializeApp(config);
    auth = initializeAuth(app, {
      persistence: returning ? browserSessionPersistence : inMemoryPersistence,
      ...(!windowsApp ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
    });
    return auth;
  };
  instance = {
    get auth() {
      return session();
    },
    get db() {
      session();
      db ??= initializeFirestore(app, { localCache: memoryLocalCache() });
      return db;
    },
    login: windowsApp
      ? async () => signInWithCredential(session(), await desktop())
      : () => signInWithPopup(session(), google()),
    fresh: windowsApp
      ? async (user) => reauthenticateWithCredential(user, await desktop())
      : (user) => reauthenticateWithPopup(user, google()),
    redirect: windowsApp
      ? null
      : (verify) =>
          beginRedirect(session(), verify, () =>
            verify
              ? reauthenticateWithRedirect(verify.user, google())
              : signInWithRedirect(auth, google()),
          ),
    returning: returning ? () => finishRedirect(session(), () => getRedirectResult(auth)) : null,
  };
  return instance;
}
