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
  const app = initializeApp(config);
  const returning = !windowsApp && hasRedirect();
  const auth = initializeAuth(app, {
    persistence: returning ? browserSessionPersistence : inMemoryPersistence,
    ...(!windowsApp ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
  });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  instance = {
    auth,
    db,
    login: windowsApp
      ? async () => signInWithCredential(auth, await desktop())
      : () => signInWithPopup(auth, google()),
    fresh: windowsApp
      ? async (user) => reauthenticateWithCredential(user, await desktop())
      : (user) => reauthenticateWithPopup(user, google()),
    redirect: windowsApp
      ? null
      : (verify) =>
          beginRedirect(auth, verify, () =>
            verify
              ? reauthenticateWithRedirect(verify.user, google())
              : signInWithRedirect(auth, google()),
          ),
    returning: returning ? () => finishRedirect(auth, () => getRedirectResult(auth)) : null,
  };
  return instance;
}
